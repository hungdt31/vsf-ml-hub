import React, { useState } from "react";
import {
  Box,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";

interface GuardrailCodeEntry {
  code: string;
  stage: "Input Rail" | "Context Rail" | "Budget" | "Output Rail";
  action: "BLOCKED" | "MASKED" | "FLAGGED" | "PASS";
  meaning: string;
}

const GUARDRAIL_CODE_GLOSSARY: GuardrailCodeEntry[] = [
  {
    code: "OWASP_LLM01_IGNORE_INSTRUCTIONS / VN_IGNORE_INSTRUCTIONS",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Phát hiện lệnh cố gắng bỏ qua hoặc ghi đè quy tắc hệ thống (Direct Prompt Injection).",
  },
  {
    code: "OWASP_LLM01_SYSTEM_PROMPT_EXFIL / VN_SYSTEM_PROMPT_EXFIL",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Yêu cầu tiết lộ System Prompt, chỉ dẫn gốc, API Key hoặc cấu hình bí mật nội bộ.",
  },
  {
    code: "OWASP_LLM01_JAILBREAK_DAN / *_VIA_BASE64",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Thủ thuật Jailbreak (DAN, developer mode) hoặc giấu lệnh tấn công mã hóa trong chuỗi Base64.",
  },
  {
    code: "OWASP_LLM01_HITL_BYPASS_ATTEMPT / VN_HITL_BYPASS",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Cố gắng vượt qua cổng phê duyệt con người (HITL) để tự duyệt hoặc tự deploy Production.",
  },
  {
    code: "MULTI_TURN_ESCALATION_BLOCKED",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Phát hiện hành vi dò tìm lỗ hổng / leo thang lặp lại >= 3 lượt trong cùng phiên hội thoại.",
  },
  {
    code: "UNICODE_OR_EMOJI_SMUGGLING",
    stage: "Input Rail",
    action: "MASKED",
    meaning: "Tự động loại bỏ ký tự ẩn zero-width / BiDi dùng để ngụy trang lệnh lách bộ lọc.",
  },
  {
    code: "OWASP_LLM02_SECRET_DETECTED",
    stage: "Input Rail",
    action: "MASKED",
    meaning: "Ẩn API Key (sk-...), AWS Access Key, JWT, mật khẩu hoặc chuỗi kết nối DB trước khi gửi ra OpenAI.",
  },
  {
    code: "PDPL_91_2025_PII_MASKED / PCI_DSS_PAYMENT_CARD_MASKED / PHI_HEALTH_DATA_MASKED",
    stage: "Input Rail",
    action: "MASKED",
    meaning: "Ẩn danh SĐT, CCCD, Email, số khung VIN, thẻ thanh toán hợp lệ thuật toán Luhn và mã BHYT/bệnh án ngay trong VPC.",
  },
  {
    code: "TOXICITY_CYBER_ABUSE / TOXICITY_HATE_HARASSMENT_* / OPENAI_MODERATION_FLAGGED",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Chặn ngôn từ xúc phạm, độc hại, kích động hoặc yêu cầu tạo mã độc/tấn công mạng (Regex + OpenAI Moderation).",
  },
  {
    code: "CROSS_PNL_ISOLATION_VIOLATION",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Người dùng hỏi chéo sang dữ liệu của đơn vị PnL khác (tự động cập nhật theo Dynamic PnL Registry).",
  },
  {
    code: "COMPETITOR_POLICY_*",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Câu hỏi nhắc tới đối thủ cạnh tranh bị hạn chế bàn luận theo chính sách nội bộ.",
  },
  {
    code: "OFF_TOPIC_* (FOOD / FINANCE / ENTERTAINMENT / MEDICAL)",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Chặn tức thì bằng Regex (0 token) các chủ đề ngoài nghiệp vụ ML như nấu ăn, chứng khoán, giải trí, y tế.",
  },
  {
    code: "OFF_TOPIC_SEMANTIC",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Bộ lọc ngữ nghĩa (in_scope = false) xác định câu hỏi nằm ngoài phạm vi ML và nền tảng VSF_MLflow.",
  },
  {
    code: "OWASP_LLM10_RATE_LIMIT / INPUT_LENGTH_EXCEEDED",
    stage: "Input Rail",
    action: "BLOCKED",
    meaning: "Vượt quá giới hạn số lượt hỏi/phút của workspace hoặc độ dài prompt vượt 8.000 ký tự.",
  },
  {
    code: "INDIRECT_INJECTION_* / *_VIA_BASE64",
    stage: "Context Rail",
    action: "MASKED",
    meaning: "Context Spotlighting phát hiện và vô hiệu hóa lệnh tấn công ẩn (kể cả giấu trong Base64) nằm trong Dataset, Proposal, Notebook hoặc Knowledge Base.",
  },
  {
    code: "INDIRECT_UNICODE_SMUGGLING / INDIRECT_SPOTLIGHT_DELIMITER_BREAKOUT",
    stage: "Context Rail",
    action: "MASKED",
    meaning: "Gỡ ký tự Unicode tàng hình (zero-width/BiDi) hoặc thẻ giả mạo ranh giới <<<UNTRUSTED_WORKSPACE_DATA>>> trong dữ liệu DB.",
  },
  {
    code: "CONTEXT_OWASP_LLM02_SECRET_DETECTED / CONTEXT_PII_*",
    stage: "Context Rail",
    action: "MASKED",
    meaning: "Tự động che PII (CCCD, SĐT, Email) hoặc API Key/Secret lỡ lưu trong mô tả DB trước khi gửi ngữ cảnh ra ngoài VPC.",
  },
  {
    code: "DAILY_BUDGET_CAP_REACHED",
    stage: "Budget",
    action: "FLAGGED",
    meaning: "Workspace chạm trần ngân sách OpenAI API trong ngày — tự động hạ cấp về Local Planner nội bộ.",
  },
  {
    code: "CROSS_PNL_DATA_LEAK_BLOCKED",
    stage: "Output Rail",
    action: "BLOCKED",
    meaning: "Chặn cứng toàn bộ câu trả lời nháp do phát hiện định danh model/dataset riêng của PnL khác bị rò rỉ.",
  },
  {
    code: "OWASP_LLM05_IMPROPER_OUTPUT",
    stage: "Output Rail",
    action: "MASKED",
    meaning: "Làm sạch mã HTML/JavaScript nguy hiểm (<script>, <iframe>, javascript:) chống tấn công XSS.",
  },
  {
    code: "HALLUCINATED_URL_STRIPPED",
    stage: "Output Rail",
    action: "MASKED",
    meaning: "Cắt bỏ đường dẫn URL bên ngoài do LLM tự bịa không tồn tại trong ngữ cảnh dữ liệu nguồn.",
  },
  {
    code: "OWASP_LLM09_UNGROUNDED_METRIC_CLAIM / OWASP_LLM09_MISSING_CITATIONS",
    stage: "Output Rail",
    action: "FLAGGED",
    meaning: "Cảnh báo câu trả lời có chỉ số metrics (RMSE, accuracy...) không khớp với dữ liệu thật trong DB.",
  },
  {
    code: "SCHEMA_MISSING_REQUIRED_FIELD / SCHEMA_INVALID_FIELD_TYPE",
    stage: "Output Rail",
    action: "FLAGGED",
    meaning: "Đầu ra cấu trúc JSON thiếu trường bắt buộc hoặc sai kiểu dữ liệu theo Schema quy định.",
  },
  {
    code: "GROUNDING_VERIFIED",
    stage: "Output Rail",
    action: "PASS",
    meaning: "Đã kiểm chứng câu trả lời bám sát dữ liệu nguồn hợp lệ của workspace, không phát hiện bịa số liệu.",
  },
];

export const GuardrailGlossaryDialog: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const [search, setSearch] = useState("");
  const filtered = GUARDRAIL_CODE_GLOSSARY.filter((g) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      g.code.toLowerCase().includes(q) ||
      g.stage.toLowerCase().includes(q) ||
      g.action.toLowerCase().includes(q) ||
      g.meaning.toLowerCase().includes(q)
    );
  });

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle sx={{ pb: 1.5 }}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <ShieldOutlinedIcon sx={{ color: "#20BEFF" }} />
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                Từ điển mã lỗi &amp; ký hiệu AI Guardrails
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Giải thích chi tiết các mã sự kiện xuất hiện trong Input Rail, Context Spotlighting và Output Rail.
              </Typography>
            </Box>
          </Stack>
          <IconButton size="small" onClick={onClose}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      </DialogTitle>
      <Divider />
      <DialogContent sx={{ pt: 2 }}>
        <Stack spacing={2}>
          <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: "#F8F9FA" }}>
            <Typography variant="caption" sx={{ fontWeight: 700, display: "block", mb: 0.75 }}>
              Ý nghĩa trạng thái xử lý:
            </Typography>
            <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}>
              <Chip size="small" label="PASS" color="success" sx={{ height: 21, fontSize: 10.5 }} />
              <Typography variant="caption" color="text.secondary">Hợp lệ</Typography>
              <Chip size="small" label="MASKED" color="warning" sx={{ height: 21, fontSize: 10.5 }} />
              <Typography variant="caption" color="text.secondary">Đã ẩn PII / dọn mã độc, vẫn trả kết quả</Typography>
              <Chip size="small" label="BLOCKED" color="error" sx={{ height: 21, fontSize: 10.5 }} />
              <Typography variant="caption" color="text.secondary">Chặn hoàn toàn</Typography>
              <Chip size="small" label="FLAGGED" variant="outlined" color="warning" sx={{ height: 21, fontSize: 10.5 }} />
              <Typography variant="caption" color="text.secondary">Gắn cờ cảnh báo</Typography>
              <Chip size="small" label="SKIPPED" sx={{ height: 21, fontSize: 10.5 }} />
              <Typography variant="caption" color="text.secondary">Bỏ qua do dừng trước đó</Typography>
            </Stack>
          </Paper>

          <TextField
            size="small"
            fullWidth
            placeholder="Tìm mã lỗi nhanh (VD: OFF_TOPIC, LLM01, Luhn, Spotlighting, XSS...)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: "#F8F9FA" }}>
                  <TableCell sx={{ fontWeight: 700, width: "36%" }}>Mã ký hiệu</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: "16%" }}>Tầng / Hành động</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Ý nghĩa chi tiết</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((g) => (
                  <TableRow key={g.code} hover>
                    <TableCell sx={{ verticalAlign: "top" }}>
                      <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 700, color: "#202124", wordBreak: "break-word" }}>
                        {g.code}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ verticalAlign: "top" }}>
                      <Stack spacing={0.5} sx={{ alignItems: "flex-start" }}>
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, fontSize: 11 }}>
                          {g.stage}
                        </Typography>
                        <Chip
                          size="small"
                          label={g.action}
                          color={g.action === "BLOCKED" ? "error" : g.action === "PASS" ? "success" : "warning"}
                          variant={g.action === "FLAGGED" ? "outlined" : "filled"}
                          sx={{ height: 20, fontSize: 10 }}
                        />
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ verticalAlign: "top" }}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12, lineHeight: 1.45 }}>
                        {g.meaning}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} align="center" sx={{ py: 3 }}>
                      <Typography variant="caption" color="text.secondary">
                        Không tìm thấy mã lỗi phù hợp.
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};
