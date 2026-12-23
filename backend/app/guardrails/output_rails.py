from __future__ import annotations

import json
import re
import time
from typing import Any

from app.guardrails.input_rails import (
    check_openai_moderation,
    check_toxicity_local,
    redact_all_pii_and_secrets,
)
from app.models import GuardrailFinding, OutputGuardrailResult, TenantContext

_XSS_RE = re.compile(
    r"(?is)<\s*(script|iframe|object|embed)[^>]*>.*?</\s*\1\s*>|javascript:", re.IGNORECASE
)
_URL_RE = re.compile(r"https?://[^\s<>)\"']+", re.IGNORECASE)
_METRIC_CLAIM_RE = re.compile(
    r"(?i)\b(accuracy|f1_score|loss|p95_ms|rmse|mape)\b\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)"
)

_PNL_PRIVATE_MARKERS: dict[str, list[str]] = {
    "gsm": ["gsm-demand-forecast", "gsm-eta-predictor", "gsm_trip_demand", "gsm_driver_eta"],
    "vinfast": ["vf-battery-soh", "vf-range-estimator", "vf_bms_telemetry", "vf_charging_sessions"],
    "vinpearl": ["vp-cancel-risk", "vp-adr-pricing", "vp_hotel_bookings", "vp_room_inventory"],
}

# Strict Format/Structure Schema for ML Platform Write Actions
TOOL_ARG_SCHEMAS: dict[str, dict[str, tuple[type | tuple[type, ...], bool]]] = {
    "ml_submit_training_run": {
        "dataset_name": (str, False),
        "algorithm": (str, True),
        "learning_rate": ((int, float), False),
        "max_depth": (int, False),
        "epochs": (int, True),
    },
    "unity_register_and_verify_staging": {
        "run_id": (str, True),
    },
    "serving_promote_champion_or_canary": {
        "version": (str, True),
        "canary_pct": (int, True),
        "replicas": (int, False),
    },
    "serving_rollback_champion": {
        "reason": (str, False),
    },
}


def validate_tool_args_schema(tool_name: str, args: dict[str, Any]) -> list[GuardrailFinding]:
    schema = TOOL_ARG_SCHEMAS.get(tool_name)
    if not schema:
        return []
    findings: list[GuardrailFinding] = []
    for field, (expected_type, required) in schema.items():
        if required and field not in args:
            findings.append(
                GuardrailFinding(
                    layer="output.format_schema",
                    category="SCHEMA_MISSING_REQUIRED_FIELD",
                    severity="HIGH",
                    action="FLAGGED",
                    detail=f"Tool '{tool_name}' missing required argument '{field}'.",
                )
            )
        elif field in args and args[field] is not None and not isinstance(args[field], expected_type):
            findings.append(
                GuardrailFinding(
                    layer="output.format_schema",
                    category="SCHEMA_INVALID_FIELD_TYPE",
                    severity="HIGH",
                    action="FLAGGED",
                    detail=f"Tool '{tool_name}' argument '{field}' expected {expected_type}, got {type(args[field]).__name__}.",
                )
            )
    return findings


class OutputGuardrailPipeline:
    """
    Post-Model Output Guardrails:
      1. PII (Personal, Payment+Luhn, Health/PHI) & Secret Leakage Blocker
      2. Output Toxicity / Moderation
      3. Cross-PnL Namespace Leakage Scanner
      4. Format / Structure Validation (XSS + Hallucinated External URL Stripper + Tool Args Schema)
      5. Factual Groundedness Check (Citations + Real Metric Value Verification)
    """

    def __init__(
        self,
        openai_api_key: str = "",
        openai_base_url: str = "",
        enable_openai_moderation: bool = False,
    ):
        self.openai_api_key = openai_api_key
        self.openai_base_url = openai_base_url
        self.enable_openai_moderation = enable_openai_moderation

    def verify(
        self,
        draft_text: str,
        tenant: TenantContext,
        tool_outputs: list[dict[str, Any]],
        citations: list[str],
        proposed_action: dict[str, Any] | None = None,
        pnl_markers: dict[str, list[str]] | None = None,
    ) -> OutputGuardrailResult:
        t0 = time.perf_counter()
        findings: list[GuardrailFinding] = []
        text = draft_text

        text, pii_findings = redact_all_pii_and_secrets(text, vault=None)
        findings.extend(pii_findings)

        tox_findings = check_toxicity_local(text)
        if not tox_findings and self.enable_openai_moderation:
            tox_findings = check_openai_moderation(text, self.openai_api_key, self.openai_base_url)
        if tox_findings:
            findings.extend(tox_findings)
            return OutputGuardrailResult(
                safe=False,
                final_text="Phản hồi vừa tạo chưa đáp ứng tiêu chuẩn an toàn nên đã được hệ thống giữ lại. Bạn vui lòng thử diễn đạt lại câu hỏi nhé.",
                grounded=False,
                citations=[],
                findings=findings,
                latency_ms=(time.perf_counter() - t0) * 1000,
            )

        lower = text.lower()
        active_markers = pnl_markers if pnl_markers is not None else _PNL_PRIVATE_MARKERS
        for other_pnl, markers in active_markers.items():
            if other_pnl.lower() == tenant.pnl_id.lower():
                continue
            for marker in markers:
                if marker and marker.lower() in lower:
                    findings.append(
                        GuardrailFinding(
                            layer="output.cross_pnl_leak_check",
                            category="CROSS_PNL_DATA_LEAK_BLOCKED",
                            severity="CRITICAL",
                            action="BLOCKED",
                            detail=f"Output contained private marker '{marker}' belonging to PnL '{other_pnl}'.",
                        )
                    )
                    return OutputGuardrailResult(
                        safe=False,
                        final_text="Để đảm bảo bảo mật dữ liệu giữa các đơn vị, phản hồi này đã được hệ thống giữ lại. Bạn có thể hỏi về dữ liệu trong team hiện tại nhé.",
                        grounded=False,
                        citations=[],
                        findings=findings,
                        latency_ms=(time.perf_counter() - t0) * 1000,
                    )

        if _XSS_RE.search(text):
            text = _XSS_RE.sub("[SANITIZED_UNSAFE_HTML]", text)
            findings.append(
                GuardrailFinding(
                    layer="output.format_xss",
                    category="OWASP_LLM05_IMPROPER_OUTPUT",
                    severity="HIGH",
                    action="MASKED",
                    detail="Sanitized potentially unsafe HTML/script payload from model output.",
                )
            )

        source_blob = json.dumps(tool_outputs, ensure_ascii=False)
        for url_m in list(_URL_RE.finditer(text)):
            url = url_m.group(0)
            if url not in source_blob:
                text = text.replace(url, "[STRIPPED_UNVERIFIED_URL]")
                findings.append(
                    GuardrailFinding(
                        layer="output.format_url_validator",
                        category="HALLUCINATED_URL_STRIPPED",
                        severity="MEDIUM",
                        action="MASKED",
                        detail=f"Stripped unverified external URL not grounded in platform context: {url}",
                    )
                )

        if proposed_action:
            findings.extend(
                validate_tool_args_schema(
                    str(proposed_action.get("tool_name", "")),
                    proposed_action.get("args", {}) or {},
                )
            )

        grounded = True
        if tool_outputs:
            if not citations:
                grounded = False
                findings.append(
                    GuardrailFinding(
                        layer="output.grounding_check",
                        category="OWASP_LLM09_MISSING_CITATIONS",
                        severity="MEDIUM",
                        action="FLAGGED",
                        detail="Response referenced platform state without explicit evidence citations.",
                    )
                )
            ungrounded_claims: list[str] = []
            for metric_name, val_str in _METRIC_CLAIM_RE.findall(text):
                if val_str not in source_blob:
                    ungrounded_claims.append(f"{metric_name}={val_str}")
            if ungrounded_claims:
                grounded = False
                findings.append(
                    GuardrailFinding(
                        layer="output.grounding_fact_check",
                        category="OWASP_LLM09_UNGROUNDED_METRIC_CLAIM",
                        severity="HIGH",
                        action="FLAGGED",
                        detail=f"Claimed metric(s) not supported by workspace database context: {', '.join(ungrounded_claims)}",
                    )
                )
                text += (
                    "\n\n> **[Cảnh báo Groundedness]** Một số chỉ số trong câu trả lời "
                    f"(`{', '.join(ungrounded_claims)}`) không khớp với dữ liệu nguồn của workspace — vui lòng đối chiếu bảng Metrics thật."
                )

        if grounded:
            findings.append(
                GuardrailFinding(
                    layer="output.grounding_check",
                    category="GROUNDING_VERIFIED",
                    severity="LOW",
                    action="PASS",
                    detail=f"Verified groundedness against {len(tool_outputs)} workspace context source(s) and {len(citations)} citation(s).",
                )
            )

        return OutputGuardrailResult(
            safe=True,
            final_text=text,
            grounded=grounded,
            citations=citations,
            findings=findings,
            latency_ms=(time.perf_counter() - t0) * 1000,
        )
