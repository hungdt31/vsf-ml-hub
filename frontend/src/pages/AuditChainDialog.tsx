import React, { useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CheckIcon from "@mui/icons-material/Check";
import LinkIcon from "@mui/icons-material/Link";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import SearchIcon from "@mui/icons-material/Search";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import { AuditLogEntry, WorkspaceStats } from "../types";

export const GENESIS_HASH = "0".repeat(64);

export function shortHash(h?: string, len = 10): string {
  if (!h) return "—";
  if (h === GENESIS_HASH) return "GENESIS";
  return h.slice(0, len);
}

export function formatAuditTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.replace("T", " ").slice(0, 19);
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function getAuditActionStyle(action: string): { bg: string; color: string; border: string } {
  const up = action.toUpperCase();
  if (up.includes("DELETE") || up.includes("REJECT") || up.includes("REMOVED")) {
    return { bg: "#FEF2F2", color: "#B91C1C", border: "#FECACA" };
  }
  if (up.includes("APPROV") || up.includes("CREAT") || up.includes("REGISTER") || up.includes("DEPLOY")) {
    return { bg: "#ECFDF5", color: "#047857", border: "#A7F3D0" };
  }
  if (up.includes("POLICY") || up.includes("GUARDRAIL") || up.includes("SECURITY")) {
    return { bg: "#FFF7ED", color: "#C2410C", border: "#FED7AA" };
  }
  return { bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE" };
}

export function formatAuditDetail(detail: Record<string, unknown> | undefined): string {
  if (!detail || typeof detail !== "object") return "—";
  const entries = Object.entries(detail).filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!entries.length) return "—";
  return entries
    .map(([k, v]) => {
      const val = typeof v === "object" ? JSON.stringify(v) : String(v);
      return `${k}: ${val.length > 60 ? `${val.slice(0, 60)}…` : val}`;
    })
    .join(" · ");
}

interface AuditChainDialogProps {
  open: boolean;
  onClose: () => void;
  workspaceName: string;
  auditChain: WorkspaceStats["audit_chain"];
  entries: AuditLogEntry[];
}

export const AuditChainDialog: React.FC<AuditChainDialogProps> = ({
  open,
  onClose,
  workspaceName,
  auditChain,
  entries,
}) => {
  const [query, setQuery] = useState("");
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((row) => {
      const hay = [
        `#${row.seq}`,
        row.action,
        row.actor_name || "",
        row.actor_email || "",
        row.actor_id,
        row.hash,
        row.prev_hash || "",
        JSON.stringify(row.detail || {}),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [entries, query]);

  const handleCopy = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedHash(text);
    setTimeout(() => setCopiedHash((prev) => (prev === text ? null : prev)), 1500);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: "16px", overflow: "hidden" } } }}
    >
      <DialogTitle sx={{ pb: 1.5, borderBottom: "1px solid #E8EAED" }}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 2 }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <Box
              sx={{
                width: 38,
                height: 38,
                borderRadius: "10px",
                bgcolor: auditChain.valid ? "#ECFDF5" : "#FEF2F2",
                color: auditChain.valid ? "#047857" : "#B91C1C",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: `1px solid ${auditChain.valid ? "#A7F3D0" : "#FECACA"}`,
              }}
            >
              {auditChain.valid ? <VerifiedUserOutlinedIcon fontSize="small" /> : <ReportProblemOutlinedIcon fontSize="small" />}
            </Box>
            <Box>
              <Typography variant="h6" sx={{ fontSize: "1.05rem", fontWeight: 700 }}>
                WORM Audit Chain (SHA-256)
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Sổ cái chỉ-ghi (Write-Once-Read-Many) · Chống sửa/xóa log & chống chối bỏ (Non-Repudiation) · {workspaceName}
              </Typography>
            </Box>
          </Stack>
          <IconButton onClick={onClose} size="small" aria-label="Đóng">
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      </DialogTitle>

      <DialogContent sx={{ pt: 2.5, pb: 3 }}>
        <Stack spacing={2.5}>
          {/* Verification Banner */}
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              borderRadius: "12px",
              bgcolor: auditChain.valid ? "#F0FDF4" : "#FEF2F2",
              borderColor: auditChain.valid ? "#BBF7D0" : "#FECACA",
            }}
          >
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}
            >
              <Box>
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                  <LockOutlinedIcon sx={{ fontSize: 16, color: auditChain.valid ? "#15803D" : "#B91C1C" }} />
                  <Typography
                    variant="subtitle2"
                    sx={{ fontWeight: 700, color: auditChain.valid ? "#166534" : "#991B1B" }}
                  >
                    {auditChain.valid
                      ? `Toàn vẹn chuỗi hợp lệ — Đã kiểm toán ${auditChain.checked} bản ghi liên tiếp`
                      : `Cảnh báo đứt gãy chuỗi tại bản ghi #${auditChain.broken_at ?? "?"} (tổng ${auditChain.checked} bản ghi)`}
                  </Typography>
                </Stack>
                <Typography variant="caption" sx={{ color: auditChain.valid ? "#15803D" : "#B91C1C", display: "block" }}>
                  Công thức niêm phong: <code>SHA256(prev_hash | workspace_id | actor_id | action | detail | timestamp)</code>
                </Typography>
              </Box>

              {auditChain.head && (
                <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexShrink: 0 }}>
                  <Box
                    sx={{
                      px: 1.25,
                      py: 0.6,
                      borderRadius: "8px",
                      bgcolor: "#FFFFFF",
                      border: "1px solid #D1FAE5",
                      fontFamily: "monospace",
                      fontSize: "0.75rem",
                      color: "#065F46",
                    }}
                  >
                    Head: {auditChain.head.slice(0, 18)}…{auditChain.head.slice(-8)}
                  </Box>
                  <Tooltip title={copiedHash === auditChain.head ? "Đã sao chép!" : "Sao chép Head SHA-256 đầy đủ"}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => handleCopy(auditChain.head!)}
                      startIcon={copiedHash === auditChain.head ? <CheckIcon fontSize="small" /> : <ContentCopyIcon fontSize="small" />}
                      sx={{
                        borderRadius: "8px",
                        textTransform: "none",
                        fontSize: "0.75rem",
                        minWidth: "auto",
                        bgcolor: "#FFFFFF",
                      }}
                    >
                      {copiedHash === auditChain.head ? "Đã chép" : "Copy"}
                    </Button>
                  </Tooltip>
                </Stack>
              )}
            </Stack>
          </Paper>

          {/* Search & summary bar */}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
            <TextField
              size="small"
              placeholder="Lọc theo hành động, người thực hiện, mã hash hoặc #seq..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ width: { xs: "100%", sm: 380 } }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" sx={{ color: "text.secondary" }} />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Typography variant="caption" color="text.secondary">
              Hiển thị <strong>{filtered.length}</strong> / {entries.length} bản ghi gần nhất của workspace & hệ thống
            </Typography>
          </Stack>

          {/* Ledger Table */}
          <TableContainer
            component={Paper}
            variant="outlined"
            sx={{ borderRadius: "12px", maxHeight: 440 }}
          >
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700, bgcolor: "#F8F9FA", width: 68, whiteSpace: "nowrap" }}>#Seq</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: "#F8F9FA", minWidth: 128, whiteSpace: "nowrap" }}>Thời gian</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: "#F8F9FA", minWidth: 185, whiteSpace: "nowrap" }}>Người thực hiện</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: "#F8F9FA", minWidth: 190, whiteSpace: "nowrap" }}>Hành động</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: "#F8F9FA", minWidth: 200, whiteSpace: "nowrap" }}>Chi tiết sự kiện</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: "#F8F9FA", minWidth: 245, whiteSpace: "nowrap" }}>Chuỗi liên hoàn (prev → hash)</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 4, color: "text.secondary" }}>
                      Không tìm thấy bản ghi audit phù hợp.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((row, idx) => {
                    const style = getAuditActionStyle(row.action);
                    const olderRow = filtered[idx + 1];
                    const isDirectlyLinked = Boolean(olderRow && row.prev_hash && row.prev_hash === olderRow.hash);
                    return (
                      <TableRow key={row.seq} hover>
                        <TableCell sx={{ fontFamily: "monospace", fontWeight: 700, color: "#374151" }}>
                          #{row.seq}
                        </TableCell>
                        <TableCell sx={{ fontSize: "0.78rem", color: "text.secondary", whiteSpace: "nowrap" }}>
                          {formatAuditTime(row.created_at)}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: "nowrap" }}>
                          <Typography variant="body2" sx={{ fontWeight: 600, fontSize: "0.82rem", lineHeight: 1.3 }}>
                            {row.actor_name || row.actor_id}
                          </Typography>
                          {row.actor_name && (
                            <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace", fontSize: "0.7rem" }}>
                              {row.actor_email || row.actor_id}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={row.action}
                            size="small"
                            sx={{
                              height: 22,
                              fontSize: "0.7rem",
                              fontWeight: 700,
                              fontFamily: "monospace",
                              bgcolor: style.bg,
                              color: style.color,
                              border: `1px solid ${style.border}`,
                              borderRadius: "6px",
                            }}
                          />
                        </TableCell>
                        <TableCell sx={{ fontSize: "0.78rem", color: "#374151", maxWidth: 320 }}>
                          <Tooltip title={JSON.stringify(row.detail || {}, null, 2)} placement="top-start">
                            <Box
                              sx={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                              }}
                            >
                              {formatAuditDetail(row.detail)}
                            </Box>
                          </Tooltip>
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexWrap: "nowrap" }}>
                            <Tooltip title={`prev_hash: ${row.prev_hash || "N/A"}`}>
                              <Box
                                component="span"
                                sx={{
                                  px: 0.75,
                                  py: 0.25,
                                  borderRadius: "5px",
                                  bgcolor: row.prev_hash === GENESIS_HASH ? "#EEF2FF" : "#F3F4F6",
                                  color: row.prev_hash === GENESIS_HASH ? "#4338CA" : "#4B5563",
                                  fontFamily: "monospace",
                                  fontSize: "0.71rem",
                                  fontWeight: 600,
                                }}
                              >
                                {shortHash(row.prev_hash, 8)}
                              </Box>
                            </Tooltip>
                            <Tooltip
                              title={
                                isDirectlyLinked
                                  ? `Khớp trực tiếp với hash của bản ghi #${olderRow.seq}`
                                  : "Liên kết tới bản ghi kế trước trong chuỗi toàn hệ thống"
                              }
                            >
                              <LinkIcon
                                sx={{
                                  fontSize: 14,
                                  color: isDirectlyLinked ? "#16A34A" : "#9CA3AF",
                                }}
                              />
                            </Tooltip>
                            <Tooltip title={`hash: ${row.hash} (bấm để sao chép)`}>
                              <Box
                                component="span"
                                onClick={() => handleCopy(row.hash)}
                                sx={{
                                  px: 0.75,
                                  py: 0.25,
                                  borderRadius: "5px",
                                  bgcolor: copiedHash === row.hash ? "#DCFCE7" : "#ECFDF5",
                                  color: "#065F46",
                                  border: "1px solid #A7F3D0",
                                  fontFamily: "monospace",
                                  fontSize: "0.71rem",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                {shortHash(row.hash, 10)}
                              </Box>
                            </Tooltip>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};
