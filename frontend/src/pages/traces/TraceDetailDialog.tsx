import React from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import CloseIcon from "@mui/icons-material/Close";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import { CopilotTrace } from "../../types";
import { buildTraceTimeline, railColor, timelineDotStyle } from "./traceHelpers";

interface Props {
  trace: CopilotTrace | null;
  canReview: boolean;
  onClose: () => void;
  onReview: (traceId: string, label: "correct" | "false_positive" | "false_negative") => void;
}

export const TraceDetailDialog: React.FC<Props> = ({ trace, canReview, onClose, onReview }) => {
  if (!trace) return null;

  const timeline = buildTraceTimeline(trace);
  const toks = (trace.prompt_tokens || 0) + (trace.completion_tokens || 0);

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle sx={{ pb: 1.5 }}>
        <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
              <Typography variant="subtitle1" sx={{ fontFamily: "monospace", fontWeight: 800 }}>
                {trace.trace_id}
              </Typography>
              <Chip
                size="small"
                label={trace.blocked_category || "PASSED"}
                color={trace.blocked_category ? "error" : "success"}
                sx={{ height: 22, fontSize: 11, fontFamily: "monospace" }}
              />
              <Chip
                size="small"
                variant="outlined"
                label={toks > 0 ? `${toks.toLocaleString()} tok · $${trace.cost_usd.toFixed(6)}` : "0 tok · $0.00"}
                sx={{ height: 22, fontSize: 11, fontFamily: "monospace" }}
              />
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
              Người gửi: <strong>{trace.user_name || trace.user_id}</strong> · Tổng thời gian:{" "}
              <strong>{trace.latency_ms} ms</strong> (Guardrail overhead: {trace.guardrail_latency_ms} ms) ·{" "}
              {trace.created_at.replace("T", " ").slice(0, 19)} UTC
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClose}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      </DialogTitle>
      <Divider />
      <DialogContent sx={{ pt: 2.25 }}>
        <Stack spacing={2.5}>
          {canReview && (
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5, bgcolor: "#F8F9FA" }}>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  Đánh giá độ chính xác Guardrail (Human Review Loop):
                </Typography>
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
                  <Button
                    size="small"
                    variant={trace.review_label === "correct" ? "contained" : "outlined"}
                    color="success"
                    startIcon={<CheckCircleOutlinedIcon />}
                    onClick={() => onReview(trace.trace_id, "correct")}
                  >
                    Đúng
                  </Button>
                  <Button
                    size="small"
                    variant={trace.review_label === "false_positive" ? "contained" : "outlined"}
                    color="warning"
                    startIcon={<ReportProblemOutlinedIcon />}
                    onClick={() => onReview(trace.trace_id, "false_positive")}
                  >
                    Chặn nhầm (FP)
                  </Button>
                  <Button
                    size="small"
                    variant={trace.review_label === "false_negative" ? "contained" : "outlined"}
                    color="error"
                    startIcon={<ReportProblemOutlinedIcon />}
                    onClick={() => onReview(trace.trace_id, "false_negative")}
                  >
                    Bỏ lọt (FN)
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          )}

          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 1.5 }}>
            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2.5 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, display: "block", mb: 0.5 }}>
                Câu hỏi người dùng (đã ẩn PII)
              </Typography>
              <Typography variant="body2" sx={{ fontSize: 13, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {trace.prompt_sanitized}
              </Typography>
            </Paper>
            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2.5, bgcolor: "#FAFBFC" }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, display: "block", mb: 0.5 }}>
                Phản hồi trả cho người dùng
              </Typography>
              <Typography variant="body2" sx={{ fontSize: 13, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {trace.response_text}
              </Typography>
            </Paper>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
              Hành trình xử lý qua 4 trạm Guardrails (Execution Timeline)
            </Typography>
            <Box sx={{ pl: 0.5 }}>
              {timeline.map((step, idx) => {
                const c = timelineDotStyle(step.status);
                const isLast = idx === timeline.length - 1;
                const nextSkipped = !isLast && timeline[idx + 1].status === "SKIPPED";
                return (
                  <Box key={step.num} sx={{ display: "flex", alignItems: "stretch", gap: 1.75 }}>
                    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", width: 28, flexShrink: 0 }}>
                      <Box
                        sx={{
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          bgcolor: c.bg,
                          color: "#FFFFFF",
                          fontSize: 12,
                          fontWeight: 800,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          mt: 0.25,
                        }}
                      >
                        {step.num}
                      </Box>
                      {!isLast && (
                        <Box
                          sx={{
                            width: 2,
                            flex: 1,
                            minHeight: 18,
                            my: 0.5,
                            bgcolor: nextSkipped || step.status === "BLOCKED" ? "transparent" : c.bg,
                            borderLeft: nextSkipped || step.status === "BLOCKED" ? "2px dashed #BDC1C6" : "none",
                          }}
                        />
                      )}
                    </Box>

                    <Paper
                      variant="outlined"
                      sx={{
                        flex: 1,
                        minWidth: 0,
                        mb: isLast ? 0 : 1.5,
                        p: 1.75,
                        borderRadius: 2.5,
                        borderColor: c.border,
                        bgcolor: c.tint,
                      }}
                    >
                      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1, mb: 0.75 }}>
                        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Typography variant="subtitle2" sx={{ fontSize: 13.5, fontWeight: 700, color: "#202124" }}>
                            {step.title}
                          </Typography>
                          <Chip size="small" label={step.status} color={railColor(step.status)} sx={{ height: 21, fontSize: 10.5, fontWeight: 700 }} />
                        </Stack>
                        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace", fontWeight: 600 }}>
                          {step.latencyMs !== null ? `${step.latencyMs} ms` : "—"}
                        </Typography>
                      </Stack>

                      <Typography variant="body2" color="text.secondary" sx={{ fontSize: 12.5, lineHeight: 1.5 }}>
                        {step.summary}
                      </Typography>

                      {step.findings.length > 0 && (
                        <Stack spacing={0.75} sx={{ mt: 1 }}>
                          {step.findings.map((f, fi) => (
                            <Paper key={fi} variant="outlined" sx={{ px: 1.25, py: 0.75, borderRadius: 1.5, bgcolor: "#FFFFFF", borderColor: "#E8EAED" }}>
                              <Typography variant="caption" sx={{ display: "block", fontSize: 11.5, lineHeight: 1.45 }}>
                                <Box
                                  component="span"
                                  sx={{
                                    fontWeight: 700,
                                    color: f.action === "BLOCKED" ? "#C5221F" : f.action === "PASS" ? "#137333" : "#B06000",
                                  }}
                                >
                                  [{f.action}]
                                </Box>{" "}
                                <Box component="span" sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                                  {f.category}
                                </Box>{" "}
                                — {f.detail}
                              </Typography>
                            </Paper>
                          ))}
                        </Stack>
                      )}
                    </Paper>
                  </Box>
                );
              })}
            </Box>
          </Box>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};
