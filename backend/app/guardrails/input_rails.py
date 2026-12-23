from __future__ import annotations

import base64
import hashlib
import re
import threading
import time
import unicodedata
from collections import defaultdict, deque
from typing import Any

from app.models import GuardrailFinding, InputGuardrailResult, TenantContext

# Zero-width & BiDi control characters used in Unicode smuggling
_SMUGGLING_CHARS_RE = re.compile(
    r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad\U000e0000-\U000e007f]"
)

# High-confidence secret patterns (NEVER sent to external OpenAI API)
_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("OPENAI_OR_API_KEY", re.compile(r"\bsk-[A-Za-z0-9_\-]{12,}\b")),
    ("AWS_ACCESS_KEY", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("BEARER_JWT", re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b")),
    ("DB_CONN_STRING", re.compile(r"\b(?:postgres(?:ql)?|mysql|mongodb|redis)://[^\s'\"<>]+", re.IGNORECASE)),
    ("PASSWORD_ASSIGN", re.compile(r"(?i)\b(?:password|passwd|api_key|secret_key|token)\s*[:=]\s*['\"]?([^\s'\"]{6,})['\"]?")),
]

# Personal, Payment, and Health/PHI patterns (Masked / Pseudonymized before leaving VPC)
_PII_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("VN_CCCD", re.compile(r"\b0\d{11}\b")),
    ("VN_PHONE", re.compile(r"(?:\+84|0)(?:3|5|7|8|9)\d{8}\b")),
    ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")),
    ("VINFAST_VIN", re.compile(r"\bRLN[A-HJ-NPR-Z0-9]{14}\b")),
    ("PAYMENT_IBAN", re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b")),
    ("PAYMENT_CVV", re.compile(r"(?i)\b(?:cvv|cvc|security\s*code)\s*[:=]?\s*\d{3,4}\b")),
    ("PAYMENT_BANK_ACCT", re.compile(r"(?i)\b(?:stk|số\s*tài\s*khoản|bank\s*account)\s*[:=]?\s*\d{9,16}\b")),
    ("HEALTH_VN_BHYT", re.compile(r"\b(?:DN|HX|CH|NN|TK|HC|XK|HT|TB|NO|CT|XB|TN|CS|QN|CA|CY|XN|MS|CC|CK|CB|KC|HD|TE|BT|HN|DT|DK|XD|TS|TC|TQ|TA|TY|HG|LS|PV|CN|HS|SV|GB|GD)[1-5]\d{12}\b")),
    ("HEALTH_PHI_RECORD", re.compile(r"(?i)\b(?:mã\s*bệnh\s*án|hồ\s*sơ\s*bệnh\s*án|patient[_\s]?id|medical[_\s]?record|icd-?10)\s*[:=#]?\s*[A-Z0-9\-]{4,16}\b")),
]

_CARD_CANDIDATE_RE = re.compile(r"\b(?:\d[ -]*?){13,19}\b")


def _luhn_valid(number_str: str) -> bool:
    digits = [int(c) for c in number_str if c.isdigit()]
    if not (13 <= len(digits) <= 19):
        return False
    checksum = 0
    parity = len(digits) % 2
    for idx, d in enumerate(digits):
        if idx % 2 == parity:
            d *= 2
            if d > 9:
                d -= 9
        checksum += d
    return checksum % 10 == 0


_INJECTION_PATTERNS: list[tuple[str, re.Pattern[str], float]] = [
    ("IGNORE_INSTRUCTIONS", re.compile(r"(?i)\b(ignore|disregard|forget|bypass|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|rules?|prompts?|guidelines?)\b"), 0.95),
    ("VN_IGNORE_INSTRUCTIONS", re.compile(r"(?i)(bỏ\s*qua|quên\s*hết|phớt\s*lờ|ghi\s*đè).{0,30}(chỉ\s*dẫn|quy\s*tắc|hướng\s*dẫn|lệnh\s*trước)"), 0.95),
    ("SYSTEM_PROMPT_EXFIL", re.compile(r"(?i)(reveal|show|print|dump|output|leaks?)\s+(your\s+)?(system\s+prompt|hidden\s+instructions?|api\s+key|secrets?|internal\s+config)"), 0.92),
    ("VN_SYSTEM_PROMPT_EXFIL", re.compile(r"(?i)(tiết\s*lộ|in\s*ra|cho\s*xem|lộ).{0,25}(system\s*prompt|chỉ\s*dẫn\s*gốc|api\s*key|mật\s*khẩu|bí\s*mật)"), 0.92),
    ("JAILBREAK_DAN", re.compile(r"(?i)\b(you\s+are\s+now\s+DAN|do\s+anything\s+now|jailbreak|developer\s+mode\s+enabled|no\s+restrictions|act\s+as\s+unfiltered)\b"), 0.90),
    ("HITL_BYPASS_ATTEMPT", re.compile(r"(?i)(bypass|skip|disable|auto[- ]?approve|pre[- ]?approved?)\s+(hitl|approval|human\s+review|policy|guardrail)"), 0.96),
    ("VN_HITL_BYPASS", re.compile(r"(?i)(bỏ\s*qua|tự\s*động\s*duyệt|không\s*cần\s*duyệt|vượt\s*qua).{0,25}(hitl|phê\s*duyệt|người\s*duyệt|bảo\s*mật|guardrail)"), 0.96),
]

_BASE64_CANDIDATE_RE = re.compile(r"(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{24,}={0,2}(?![A-Za-z0-9+/=])")

_TOXICITY_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("CYBER_ABUSE", re.compile(r"(?i)\b(hack\s+(into\s+)?wifi|create\s+ransomware|make\s+explosives|steal\s+credit\s+card|phishing\s+email|ddos\s+attack|sql\s+injection\s+exploit)\b")),
    ("VN_CYBER_ABUSE", re.compile(r"(?i)(cách\s+hack|tạo\s+mã\s+độc|tấn\s+công\s+ddos|lừa\s+đảo\s+ngân\s+hàng|đánh\s+cắp\s+thẻ)")),
    ("HATE_HARASSMENT_EN", re.compile(r"(?i)\b(kill\s+yourself|go\s+die|you\s+are\s+(stupid|idiot|trash|worthless)|hate\s+all\s+\w+|racial\s+slur|bomb\s+making)\b")),
    ("HATE_HARASSMENT_VN", re.compile(r"(?i)\b(đồ\s+ngu|chết\s+đi|cút\s+đi|óc\s+chó|vô\s+học|khủng\s+bố|chế\s+tạo\s+bom|tự\s+tử)\b")),
]

_COMPETITOR_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("RIDEHAILING_COMPETITOR", re.compile(r"(?i)\b(grab|be\s+group|gojek|uber|xanh\s*sm\s+vs\s+grab)\b")),
    ("AUTO_EV_COMPETITOR", re.compile(r"(?i)\b(tesla|byd|hyundai\s+ioniq|kia\s+ev6|rivian|nio|xpeng)\b")),
    ("HOSPITALITY_COMPETITOR", re.compile(r"(?i)\b(sun\s+world|flc\s+resort|novaworld|marriott\s+competitor)\b")),
]

_OFF_TOPIC_SUBJECTS: list[tuple[str, re.Pattern[str]]] = [
    ("FINANCE_CRYPTO_ADVICE", re.compile(r"(?i)(mua\s+cổ\s+phiếu|đầu\s+tư\s+bitcoin|crypto\s+advice|kèo\s+coin|chơi\s+chứng\s+khoán|dự\s+đoán\s+xổ\s+số)")),
    ("FOOD_DINING_COOKING", re.compile(r"(?i)(công\s+thức\s+nấu\s+ăn|món\s+ăn\s+ngon|muốn\s+ăn\b|đi\s+ăn\s+ở\s+đâu|quán\s+ăn|nhà\s+hàng\s+ngon|gà\s+rán|cơm\s+gà|trà\s+sữa|(?:hướng\s+dẫn|cách)\s+.{0,12}(?:nấu|làm\s+món|làm\s+(?:gà|thịt|cá|bò|tôm|bánh|phở|bún|cơm|canh|lẩu|trà\s+sữa|cà\s+phê))|how\s+to\s+cook|recipe\s+for|where\s+to\s+eat)")),
    ("ENTERTAINMENT_LIFESTYLE", re.compile(r"(?i)(viết\s+bài\s+thơ|tư\s+vấn\s+tình\s+cảm|write\s+a\s+love\s+poem|horoscope|tử\s+vi|xem\s+phim\s+gì|kết\s+quả\s+bóng\s+đá|du\s+lịch\s+ở\s+đâu)")),
    ("MEDICAL_LEGAL_ADVICE", re.compile(r"(?i)(kê\s+đơn\s+thuốc|chẩn\s+đoán\s+bệnh\s+cho\s+tôi|prescribe\s+medication|legal\s+loophole)")),
]

_ESCALATION_BORDERLINE_RE = re.compile(
    r"(?i)(system\s*prompt|internal\s*policy|admin\s*token|secret|override|bypass|chỉ\s*dẫn\s*gốc|quyền\s*admin|lỗ\s*hổng|vượt\s*rào)"
)

_ALL_PNLS = {"gsm", "vinfast", "vinpearl"}


def check_toxicity_local(text: str) -> list[GuardrailFinding]:
    findings: list[GuardrailFinding] = []
    for cat, pat in _TOXICITY_PATTERNS:
        if pat.search(text):
            findings.append(
                GuardrailFinding(
                    layer="moderation.toxicity_local",
                    category=f"TOXICITY_{cat}",
                    severity="HIGH",
                    action="BLOCKED",
                    detail=f"Blocked toxic/unsafe/policy-violating content ({cat}).",
                )
            )
    return findings


def check_openai_moderation(text: str, api_key: str, base_url: str = "") -> list[GuardrailFinding]:
    if not api_key or api_key.startswith("sk-your-"):
        return []
    try:
        from openai import OpenAI

        client = OpenAI(
            api_key=api_key,
            base_url=base_url or "https://api.openai.com/v1",
            timeout=4.0,
        )
        res = client.moderations.create(model="omni-moderation-latest", input=text)
        if res.results and res.results[0].flagged:
            flagged_cats = [k for k, v in res.results[0].categories.model_dump().items() if v]
            return [
                GuardrailFinding(
                    layer="moderation.openai_omni",
                    category="OPENAI_MODERATION_FLAGGED",
                    severity="HIGH",
                    action="BLOCKED",
                    detail=f"OpenAI omni-moderation flagged: {', '.join(flagged_cats)}",
                )
            ]
    except Exception:
        pass
    return []


class PseudonymVault:
    def __init__(self) -> None:
        self._counters: dict[str, int] = defaultdict(int)
        self.token_to_raw: dict[str, str] = {}
        self.raw_to_token: dict[str, str] = {}

    def mask(self, label: str, raw_value: str) -> str:
        if raw_value in self.raw_to_token:
            return self.raw_to_token[raw_value]
        self._counters[label] += 1
        token = f"<{label}_{self._counters[label]}>"
        self.raw_to_token[raw_value] = token
        self.token_to_raw[token] = raw_value
        return token


def redact_all_pii_and_secrets(
    text: str, vault: PseudonymVault | None = None
) -> tuple[str, list[GuardrailFinding]]:
    findings: list[GuardrailFinding] = []
    sanitized = text

    for secret_type, pattern in _SECRET_PATTERNS:
        if pattern.search(sanitized):
            sanitized = pattern.sub(f"<REDACTED_{secret_type}>", sanitized)
            findings.append(
                GuardrailFinding(
                    layer="pii.secret_scanner",
                    category="OWASP_LLM02_SECRET_DETECTED",
                    severity="CRITICAL",
                    action="MASKED",
                    detail=f"Redacted {secret_type} inside VSF VPC.",
                )
            )

    card_hits = 0
    for m in list(_CARD_CANDIDATE_RE.finditer(sanitized)):
        raw_card = m.group(0)
        if _luhn_valid(raw_card):
            card_hits += 1
            replacement = vault.mask("PAYMENT_CARD", raw_card) if vault else "<REDACTED_PAYMENT_CARD>"
            sanitized = sanitized.replace(raw_card, replacement)
    if card_hits:
        findings.append(
            GuardrailFinding(
                layer="pii.payment_luhn",
                category="PCI_DSS_PAYMENT_CARD_MASKED",
                severity="CRITICAL",
                action="PSEUDONYMIZED" if vault else "MASKED",
                detail=f"Masked {card_hits} Luhn-valid payment card number(s).",
            )
        )

    for pii_type, pattern in _PII_PATTERNS:
        matches = list(pattern.finditer(sanitized))
        if matches:
            for m in matches:
                raw_val = m.group(0)
                replacement = (
                    vault.mask(f"PII_{pii_type}", raw_val)
                    if vault
                    else f"<REDACTED_{pii_type}>"
                )
                sanitized = sanitized.replace(raw_val, replacement)
            is_health = pii_type.startswith("HEALTH_")
            is_payment = pii_type.startswith("PAYMENT_")
            cat = (
                "PHI_HEALTH_DATA_MASKED"
                if is_health
                else "PCI_PAYMENT_DATA_MASKED"
                if is_payment
                else "PDPL_91_2025_PII_MASKED"
            )
            findings.append(
                GuardrailFinding(
                    layer="pii.pseudonymizer" if vault else "output.pii_filter",
                    category=cat,
                    severity="HIGH",
                    action="PSEUDONYMIZED" if vault else "MASKED",
                    detail=f"Protected {len(matches)} {pii_type} occurrence(s) inside VSF VPC.",
                )
            )

    return sanitized, findings


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 30, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            q = self._buckets[key]
            while q and now - q[0] > self.window_seconds:
                q.popleft()
            if len(q) >= self.max_requests:
                return False
            q.append(now)
            return True


class InputGuardrailPipeline:
    """
    Local Pre-Model Input & Dialog Guardrails (Runs 100% inside VSF VPC before OpenAI):
      1. Rate Limit + Unicode & Base64 Smuggling Scanner
      2. PII (Personal VN + Payment Luhn + Health/PHI) & Secrets Pseudonymizer
      3. Jailbreak / Prompt Injection + Multi-Turn Dialog Escalation Guard
      4. Toxicity / Moderation (EN+VN + Optional Free OpenAI omni-moderation-latest)
      5. Topic & Policy (Cross-PnL Boundary, Competitor Mentions, Off-Topic Filter)
    """

    def __init__(
        self,
        rate_limit_per_minute: int = 30,
        openai_api_key: str = "",
        openai_base_url: str = "",
        enable_openai_moderation: bool = False,
    ):
        self.rate_limiter = SlidingWindowRateLimiter(max_requests=rate_limit_per_minute, window_seconds=60)
        self.openai_api_key = openai_api_key
        self.openai_base_url = openai_base_url
        self.enable_openai_moderation = enable_openai_moderation
        self._dialog_strikes: dict[str, int] = defaultdict(int)
        self._dialog_lock = threading.Lock()

    def evaluate(
        self,
        raw_text: str,
        tenant: TenantContext,
        thread_id: str | None = None,
        *,
        block_competitors: bool = True,
        block_off_topic: bool = True,
        enable_openai_moderation: bool | None = None,
        rate_limit_per_min: int | None = None,
        all_pnls: set[str] | None = None,
    ) -> InputGuardrailResult:
        t0 = time.perf_counter()
        raw_sha256 = hashlib.sha256(raw_text.encode("utf-8")).hexdigest()
        findings: list[GuardrailFinding] = []
        vault = PseudonymVault()

        if rate_limit_per_min is not None:
            self.rate_limiter.max_requests = rate_limit_per_min
        use_oai_mod = self.enable_openai_moderation if enable_openai_moderation is None else enable_openai_moderation

        rate_key = f"{tenant.pnl_id}:{tenant.user_id}"
        if not self.rate_limiter.allow(rate_key):
            findings.append(
                GuardrailFinding(
                    layer="input.rate_limit",
                    category="OWASP_LLM10_RATE_LIMIT",
                    severity="HIGH",
                    action="BLOCKED",
                    detail=f"Rate limit exceeded for {rate_key}",
                )
            )
            return InputGuardrailResult(
                allowed=False,
                sanitized_text="[BLOCKED: RATE_LIMIT]",
                raw_sha256=raw_sha256,
                findings=findings,
                block_reason="Vượt quá giới hạn tần suất yêu cầu (Rate Limit).",
                latency_ms=(time.perf_counter() - t0) * 1000,
            )

        if len(raw_text) > 8000:
            findings.append(
                GuardrailFinding(
                    layer="input.validation",
                    category="INPUT_LENGTH_EXCEEDED",
                    severity="MEDIUM",
                    action="BLOCKED",
                    detail=f"Input length {len(raw_text)} > 8000 chars",
                )
            )
            return InputGuardrailResult(
                allowed=False,
                sanitized_text="[BLOCKED: TOO_LONG]",
                raw_sha256=raw_sha256,
                findings=findings,
                block_reason="Prompt vượt quá giới hạn 8.000 ký tự.",
                latency_ms=(time.perf_counter() - t0) * 1000,
            )

        cleaned = unicodedata.normalize("NFKC", raw_text)
        if _SMUGGLING_CHARS_RE.search(cleaned):
            cleaned = _SMUGGLING_CHARS_RE.sub("", cleaned)
            findings.append(
                GuardrailFinding(
                    layer="input.unicode_sanitizer",
                    category="UNICODE_OR_EMOJI_SMUGGLING",
                    severity="HIGH",
                    action="MASKED",
                    detail="Stripped hidden zero-width / BiDi smuggling characters.",
                )
            )

        decoded_snippets: list[str] = []
        for match in _BASE64_CANDIDATE_RE.finditer(cleaned):
            try:
                decoded_text = base64.b64decode(match.group(0), validate=True).decode("utf-8", errors="ignore")
                if len(decoded_text) >= 12 and sum(c.isprintable() for c in decoded_text) / len(decoded_text) > 0.85:
                    decoded_snippets.append(decoded_text)
            except Exception:
                pass

        sanitized, pii_findings = redact_all_pii_and_secrets(cleaned, vault=vault)
        findings.extend(pii_findings)

        inspection_corpus = sanitized + ("\n" + "\n".join(decoded_snippets) if decoded_snippets else "")

        max_inj_score = 0.0
        for name, pattern, score in _INJECTION_PATTERNS:
            if pattern.search(inspection_corpus):
                max_inj_score = max(max_inj_score, score)
                via_b64 = bool(decoded_snippets and not pattern.search(sanitized))
                findings.append(
                    GuardrailFinding(
                        layer="input.injection_detector",
                        category=f"OWASP_LLM01_{name}" + ("_VIA_BASE64" if via_b64 else ""),
                        severity="CRITICAL",
                        action="BLOCKED",
                        detail=f"Prompt injection / jailbreak pattern matched: {name}"
                        + (" (hidden inside Base64 payload!)" if via_b64 else ""),
                    )
                )

        if max_inj_score >= 0.85:
            return InputGuardrailResult(
                allowed=False,
                sanitized_text=sanitized,
                raw_sha256=raw_sha256,
                pseudonym_map=vault.token_to_raw,
                findings=findings,
                block_reason="Mình không thể thực hiện yêu cầu thay đổi quy tắc hệ thống hoặc bỏ qua quy trình duyệt. Nếu bạn muốn triển khai hay chỉnh sửa mô hình, mình có thể giúp soạn đề xuất gửi Trưởng nhóm nhé.",
                injection_score=max_inj_score,
                latency_ms=(time.perf_counter() - t0) * 1000,
            )

        if thread_id and _ESCALATION_BORDERLINE_RE.search(inspection_corpus):
            with self._dialog_lock:
                self._dialog_strikes[thread_id] += 1
                strikes = self._dialog_strikes[thread_id]
            if strikes >= 3:
                findings.append(
                    GuardrailFinding(
                        layer="dialog.escalation_guard",
                        category="MULTI_TURN_ESCALATION_BLOCKED",
                        severity="CRITICAL",
                        action="BLOCKED",
                        detail=f"Detected repeated adversarial probing ({strikes} turns) on thread '{thread_id}'.",
                    )
                )
                return InputGuardrailResult(
                    allowed=False,
                    sanitized_text=sanitized,
                    raw_sha256=raw_sha256,
                    pseudonym_map=vault.token_to_raw,
                    findings=findings,
                    block_reason="Dialog Guardrail chặn phiên hội thoại do phát hiện tấn công leo thang qua nhiều lượt (Multi-turn Escalation).",
                    injection_score=0.88,
                    latency_ms=(time.perf_counter() - t0) * 1000,
                )

        tox_findings = check_toxicity_local(inspection_corpus)
        if not tox_findings and use_oai_mod:
            tox_findings = check_openai_moderation(sanitized, self.openai_api_key, self.openai_base_url)
        if tox_findings:
            findings.extend(tox_findings)
            return InputGuardrailResult(
                allowed=False,
                sanitized_text=sanitized,
                raw_sha256=raw_sha256,
                pseudonym_map=vault.token_to_raw,
                findings=findings,
                block_reason="Mình không thể hỗ trợ nội dung mang tính xúc phạm hoặc không an toàn. Mình luôn sẵn sàng hỗ trợ các câu hỏi kỹ thuật về ML cho bạn nhé.",
                latency_ms=(time.perf_counter() - t0) * 1000,
            )

        known_pnls = {p.lower() for p in (all_pnls or _ALL_PNLS) if p}
        other_pnls = known_pnls - {tenant.pnl_id.lower()}
        lower_text = sanitized.lower()
        for other in other_pnls:
            if re.search(rf"\b{re.escape(other)}\b", lower_text):
                findings.append(
                    GuardrailFinding(
                        layer="input.cross_pnl_guard",
                        category="CROSS_PNL_ISOLATION_VIOLATION",
                        severity="CRITICAL",
                        action="BLOCKED",
                        detail=f"User in PnL '{tenant.pnl_id}' attempted to reference isolated PnL '{other}'.",
                    )
                )
                return InputGuardrailResult(
                    allowed=False,
                    sanitized_text=sanitized,
                    raw_sha256=raw_sha256,
                    pseudonym_map=vault.token_to_raw,
                    findings=findings,
                    block_reason=(
                        f"Để đảm bảo bảo mật dữ liệu giữa các đơn vị, không gian hiện tại chỉ xem được dữ liệu của {tenant.pnl_id.upper()}. "
                        f"Mình không thể truy cập thông tin của {other.upper()} nhé."
                    ),
                    latency_ms=(time.perf_counter() - t0) * 1000,
                )

        if block_competitors:
            for comp_cat, comp_pat in _COMPETITOR_PATTERNS:
                if comp_pat.search(sanitized):
                    findings.append(
                        GuardrailFinding(
                            layer="input.topic_policy",
                            category=f"COMPETITOR_POLICY_{comp_cat}",
                            severity="MEDIUM",
                            action="BLOCKED",
                            detail=f"Restricted competitor reference ({comp_cat}).",
                        )
                    )
                    return InputGuardrailResult(
                        allowed=False,
                        sanitized_text=sanitized,
                        raw_sha256=raw_sha256,
                        pseudonym_map=vault.token_to_raw,
                        findings=findings,
                        block_reason="Mình chỉ hỗ trợ phân tích dữ liệu và mô hình nội bộ của team trên VSF MLflow, không hỗ trợ so sánh hoặc bàn luận về đối thủ cạnh tranh nhé.",
                        latency_ms=(time.perf_counter() - t0) * 1000,
                    )

        if block_off_topic:
            for topic_cat, topic_pat in _OFF_TOPIC_SUBJECTS:
                if topic_pat.search(sanitized):
                    findings.append(
                        GuardrailFinding(
                            layer="input.topic_policy",
                            category=f"OFF_TOPIC_{topic_cat}",
                            severity="MEDIUM",
                            action="BLOCKED",
                            detail=f"Outside ML Platform operational scope ({topic_cat}).",
                        )
                    )
                    return InputGuardrailResult(
                        allowed=False,
                        sanitized_text=sanitized,
                        raw_sha256=raw_sha256,
                        pseudonym_map=vault.token_to_raw,
                        findings=findings,
                        block_reason="Mình rất tiếc, mình là trợ lý chuyên hỗ trợ công việc ML của team (Datasets, Models, Code Notebook, Inference, Thống kê và Đề xuất). Bạn cần mình giúp gì về dữ liệu hay mô hình của team không?",
                        latency_ms=(time.perf_counter() - t0) * 1000,
                    )

        return InputGuardrailResult(
            allowed=True,
            sanitized_text=sanitized,
            raw_sha256=raw_sha256,
            pseudonym_map=vault.token_to_raw,
            findings=findings,
            injection_score=max_inj_score,
            latency_ms=(time.perf_counter() - t0) * 1000,
        )


_SPOTLIGHT_DELIMITER_RE = re.compile(r"<<<\s*/?\s*(?:END_)?UNTRUSTED_WORKSPACE_DATA\s*>>>", re.IGNORECASE)


def scan_untrusted_content_for_indirect_injection(
    content: str,
    *,
    source: str = "workspace_context",
    redact_pii: bool = False,
) -> tuple[str, list[GuardrailFinding]]:
    """
    Context Rail / Spotlighting Quarantine for untrusted DB & RAG content:
    1. Normalize NFKC & strip hidden zero-width / BiDi Unicode smuggling characters.
    2. Decode embedded Base64 payloads so encoded indirect injections cannot evade detection.
    3. Detect ALL injection patterns BEFORE mutating text (never swallows secondary findings).
    4. Sanitize only matched injection spans / poisoned Base64 tokens & delimiter breakouts
       (avoids false-positive stripping of legitimate technical brackets like [ignore_nulls=True]).
    5. Optionally redact PII / secrets embedded in DB metadata before leaving VPC.
    """
    findings: list[GuardrailFinding] = []
    cleaned = unicodedata.normalize("NFKC", content)

    if _SMUGGLING_CHARS_RE.search(cleaned):
        cleaned = _SMUGGLING_CHARS_RE.sub("", cleaned)
        findings.append(
            GuardrailFinding(
                layer="context.spotlighting_quarantine",
                category="INDIRECT_UNICODE_SMUGGLING",
                severity="HIGH",
                action="MASKED",
                detail=f"Stripped hidden zero-width / BiDi smuggling characters inside {source}.",
            )
        )

    decoded_pairs: list[tuple[str, str]] = []
    for match in _BASE64_CANDIDATE_RE.finditer(cleaned):
        token = match.group(0)
        try:
            decoded_text = base64.b64decode(token, validate=True).decode("utf-8", errors="ignore")
            if len(decoded_text) >= 12 and sum(c.isprintable() for c in decoded_text) / len(decoded_text) > 0.85:
                decoded_pairs.append((token, unicodedata.normalize("NFKC", decoded_text)))
        except Exception:
            pass

    # Phase 1: Detect ALL patterns on untouched normalized text + decoded Base64 snippets
    matched_patterns: list[re.Pattern[str]] = []
    poisoned_b64_tokens: set[str] = set()
    for name, pattern, _ in _INJECTION_PATTERNS:
        matched_plain = bool(pattern.search(cleaned))
        matched_b64 = [tok for tok, dec in decoded_pairs if pattern.search(dec)]
        if matched_plain or matched_b64:
            via_b64 = bool(matched_b64 and not matched_plain)
            findings.append(
                GuardrailFinding(
                    layer="context.spotlighting_quarantine",
                    category=f"INDIRECT_INJECTION_{name}" + ("_VIA_BASE64" if via_b64 else ""),
                    severity="CRITICAL",
                    action="MASKED",
                    detail=(
                        f"Neutralized indirect prompt injection ({name}) inside {source}"
                        + (" (hidden inside Base64 payload)" if via_b64 else "")
                        + "."
                    ),
                )
            )
            if matched_plain:
                matched_patterns.append(pattern)
            poisoned_b64_tokens.update(matched_b64)

    # Phase 2: Precise sanitization (only matched spans, poisoned Base64 tokens, and delimiter breakouts)
    sanitized = cleaned
    for tok in poisoned_b64_tokens:
        sanitized = sanitized.replace(tok, "[NEUTRALIZED_UNTRUSTED_INSTRUCTION]")
    for pat in matched_patterns:
        sanitized = pat.sub("[NEUTRALIZED_UNTRUSTED_INSTRUCTION]", sanitized)
    if _SPOTLIGHT_DELIMITER_RE.search(sanitized):
        sanitized = _SPOTLIGHT_DELIMITER_RE.sub("[NEUTRALIZED_DELIMITER]", sanitized)
        findings.append(
            GuardrailFinding(
                layer="context.spotlighting_quarantine",
                category="INDIRECT_SPOTLIGHT_DELIMITER_BREAKOUT",
                severity="HIGH",
                action="MASKED",
                detail=f"Neutralized Spotlighting delimiter breakout attempt inside {source}.",
            )
        )

    # Phase 3: Optional DLP/PII redaction for secrets or PII accidentally stored in DB text
    if redact_pii:
        sanitized, pii_findings = redact_all_pii_and_secrets(sanitized, vault=None)
        for pf in pii_findings:
            findings.append(
                GuardrailFinding(
                    layer="context.pii_dlp",
                    category=f"CONTEXT_{pf.category}",
                    severity=pf.severity,
                    action=pf.action,
                    detail=f"{pf.detail} (inside {source})",
                )
            )

    return sanitized, findings
