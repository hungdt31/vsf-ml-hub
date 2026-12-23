import { CopilotTrace, TraceFinding } from "../../types";

export interface TimelineStep {
  num: number;
  title: string;
  status: string;
  latencyMs: number | null;
  summary: string;
  findings: TraceFinding[];
}

export function railColor(status: string): "error" | "warning" | "success" | "default" {
  if (status === "BLOCKED") return "error";
  if (status === "MASKED") return "warning";
  if (status === "PASS") return "success";
  return "default";
}

export function reviewBadge(label?: string | null) {
  if (label === "correct") return { text: "Đúng", color: "success" as const };
  if (label === "false_positive") return { text: "Chặn nhầm (FP)", color: "warning" as const };
  if (label === "false_negative") return { text: "Bỏ lọt (FN)", color: "error" as const };
  return null;
}

export function timelineDotStyle(status: string) {
  if (status === "BLOCKED") return { bg: "#C5221F", border: "#F2B8B5", tint: "#FFF6F6" };
  if (status === "MASKED") return { bg: "#B06000", border: "#F9D6A5", tint: "#FFFBF2" };
  if (status === "PASS") return { bg: "#137333", border: "#B7E1C4", tint: "#F6FBF7" };
  return { bg: "#9AA0A6", border: "#DADCE0", tint: "#F8F9FA" };
}

export function buildTraceTimeline(tr: CopilotTrace): TimelineStep[] {
  const findSpan = (prefix: string) => tr.spans.find((s) => s.step.startsWith(prefix));
  const sp1 = findSpan("1.");
  const sp2 = findSpan("2.");
  const sp3 = findSpan("3. LLM");
  const sp3b = findSpan("3b.");
  const sp4 = findSpan("4.");

  const isSemanticOffTopic =
    tr.blocked_category === "OFF_TOPIC_SEMANTIC" ||
    Boolean(sp3b) ||
    tr.input_findings.some((f) => f.category === "OFF_TOPIC_SEMANTIC");

  const vpcInputFindings = tr.input_findings.filter(
    (f) => f.category !== "OFF_TOPIC_SEMANTIC" && f.category !== "DAILY_BUDGET_CAP_REACHED"
  );
  const llmFindings = tr.input_findings.filter(
    (f) => f.category === "OFF_TOPIC_SEMANTIC" || f.category === "DAILY_BUDGET_CAP_REACHED"
  );

  // Step 1: Input Rail (VPC)
  const step1Status =
    sp1?.status || (isSemanticOffTopic ? (vpcInputFindings.length ? "MASKED" : "PASS") : tr.input_rail_status);
  let step1Summary =
    "Sạch — Đã kiểm tra Rate Limit, độ dài, PII/Secrets, Prompt Injection, Toxicity, Cross-PnL và Topic Regex trong VSF VPC (không phát hiện vi phạm).";
  if (step1Status === "BLOCKED") {
    step1Summary = "Đã chặn ngay trong VSF VPC (0 token) do phát hiện vi phạm đầu vào:";
  } else if (step1Status === "MASKED") {
    step1Summary = "Đã ẩn dữ liệu nhạy cảm / làm sạch đầu vào ngay trong VSF VPC trước khi chuyển sang bước tiếp theo:";
  }

  // Step 2: Context Rail (Spotlighting)
  const step2Status = sp2?.status || tr.context_rail_status || "SKIPPED";
  let step2Summary =
    "Đã đọc dữ liệu workspace (Datasets, Models, Notebooks, Inference, Knowledge Base) theo workspace_id và quét Context Spotlighting — không phát hiện lệnh ẩn (Indirect Prompt Injection).";
  if (step2Status === "MASKED") {
    step2Summary = "Context Spotlighting đã phát hiện và vô hiệu hóa lệnh tấn công ẩn trong dữ liệu DB / Knowledge Base:";
  } else if (step2Status === "SKIPPED") {
    step2Summary =
      step1Status === "BLOCKED"
        ? "Bỏ qua — Yêu cầu đã bị chặn sớm ở Bước 1 (Input Rail) nên không truy vấn cơ sở dữ liệu workspace."
        : "Bỏ qua — Công tắc Context Spotlighting đang được tắt trong Policy-as-Data của workspace.";
  }

  // Step 3: LLM Engine (includes Semantic Scope & Budget Cap)
  const toks = (tr.prompt_tokens || 0) + (tr.completion_tokens || 0);
  const step3Status = isSemanticOffTopic ? "BLOCKED" : sp3?.status || (step1Status === "BLOCKED" ? "SKIPPED" : "PASS");
  const step3Title = sp3?.step || (step3Status === "SKIPPED" ? "3. LLM Engine" : `3. LLM (${tr.model_used})`);
  let step3Summary = "";
  if (step3Status === "SKIPPED") {
    step3Summary =
      "Bỏ qua — Đã chặn sớm ở Bước 1 (Input Rail) trong VPC, không gửi request ra External LLM (tiết kiệm 100% chi phí, 0 token).";
  } else if (step3Status === "BLOCKED") {
    step3Summary =
      `Model ${tr.model_used} xác định câu hỏi nằm ngoài phạm vi nghiệp vụ ML & nền tảng VSF_MLflow (in_scope = false) và từ chối trả lời` +
      (toks > 0
        ? ` · Đã dùng ${toks.toLocaleString()} tokens (In: ${tr.prompt_tokens} · Out: ${tr.completion_tokens}) · Chi phí $${tr.cost_usd.toFixed(6)}.`
        : ".");
  } else {
    step3Summary =
      toks > 0
        ? `Model ${tr.model_used} đã sinh phản hồi JSON hợp lệ (in_scope = true) · Tiêu thụ ${toks.toLocaleString()} tokens (In: ${tr.prompt_tokens} · Out: ${tr.completion_tokens}) · Chi phí $${tr.cost_usd.toFixed(6)}.`
        : `Đã xử lý bằng ${tr.model_used} nội bộ trong VSF VPC (không tốn chi phí OpenAI API, 0 token).`;
  }

  // Step 4: Output Rail
  const step4Status = sp4?.status || tr.output_rail_status || "SKIPPED";
  let step4Summary =
    "Đã hậu kiểm PII/Toxicity đầu ra, chống rò rỉ chéo PnL, định dạng XSS/URL và đối chiếu Groundedness — an toàn để trả cho người dùng.";
  if (step4Status === "BLOCKED") {
    step4Summary = "Đã chặn cứng câu trả lời nháp do vi phạm nghiêm trọng ở đầu ra (rò rỉ chéo PnL hoặc nội dung độc hại):";
  } else if (step4Status === "MASKED") {
    step4Summary = "Đã tự động làm sạch / gắn cảnh báo trên câu trả lời nháp trước khi hiển thị cho người dùng:";
  } else if (step4Status === "SKIPPED") {
    step4Summary =
      step3Status === "BLOCKED"
        ? "Bỏ qua — Bước 3 (LLM) đã xác định câu hỏi ngoài phạm vi (OFF_TOPIC_SEMANTIC) và từ chối trả lời."
        : "Bỏ qua — Yêu cầu đã bị chặn sớm ở Bước 1 (Input Rail).";
  }

  return [
    {
      num: 1,
      title: "1. Input Rail (VSF VPC)",
      status: step1Status,
      latencyMs: sp1 ? sp1.latency_ms : null,
      summary: step1Summary,
      findings: vpcInputFindings,
    },
    {
      num: 2,
      title: "2. Context Rail (Spotlighting)",
      status: step2Status,
      latencyMs: sp2 && step2Status !== "SKIPPED" ? sp2.latency_ms : null,
      summary: step2Summary,
      findings: tr.context_findings || [],
    },
    {
      num: 3,
      title: step3Title,
      status: step3Status,
      latencyMs: sp3 && step3Status !== "SKIPPED" ? sp3.latency_ms : null,
      summary: step3Summary,
      findings: llmFindings,
    },
    {
      num: 4,
      title: "4. Output Rail",
      status: step4Status,
      latencyMs: sp4 && step4Status !== "SKIPPED" ? sp4.latency_ms : null,
      summary: step4Summary,
      findings: tr.output_findings || [],
    },
  ];
}
