import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Divider,
  FormControl,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import PaidOutlinedIcon from "@mui/icons-material/PaidOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import { apiFetch } from "../../api";
import { CopilotTracesResponse, Workspace } from "../../types";
import { GuardrailGlossaryDialog } from "./GuardrailGlossaryDialog";
import { TraceDetailDialog } from "./TraceDetailDialog";
import { reviewBadge } from "./traceHelpers";

export const TracesPage: React.FC<{ ws: Workspace; query: string }> = ({ ws, query }) => {
  const [data, setData] = useState<CopilotTracesResponse | null>(null);
  const [outcome, setOutcome] = useState<"ALL" | "PASSED" | "BLOCKED_INPUT" | "BLOCKED_OUTPUT">("ALL");
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [catFilters, setCatFilters] = useState<string[]>([]);

  const canReview = ws.my_role === "lead" || ws.my_role === "admin";

  const load = () => {
    const qs = outcome === "ALL" ? "?limit=200" : `?limit=200&outcome=${outcome}`;
    apiFetch<CopilotTracesResponse>(`/api/workspaces/${ws.id}/traces${qs}`)
      .then(setData)
      .catch(() => {});
  };

  useEffect(() => {
    setPage(0);
    setCatFilters([]);
    load();
  }, [ws.id, outcome]);

  useEffect(() => {
    setPage(0);
  }, [query, catFilters]);

  const submitReview = async (traceId: string, label: "correct" | "false_positive" | "false_negative") => {
    await apiFetch(`/api/workspaces/${ws.id}/traces/${traceId}/review`, {
      method: "POST",
      body: JSON.stringify({ label }),
    });
    load();
  };

  const traces = (data?.traces || []).filter(
    (t) =>
      (catFilters.length === 0 || (t.blocked_category !== null && catFilters.includes(t.blocked_category))) &&
      (!query ||
        t.trace_id.toLowerCase().includes(query) ||
        t.prompt_sanitized.toLowerCase().includes(query) ||
        (t.blocked_category || "").toLowerCase().includes(query))
  );
  const pagedTraces = traces.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);
  const selectedTrace = (data?.traces || []).find((t) => t.trace_id === selectedTraceId) || null;

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
            <Typography variant="h5">Traces & Guardrail Telemetry</Typography>
            <Tooltip title="Tra cứu ý nghĩa các mã lỗi & ký hiệu Guardrails" arrow>
              <IconButton
                size="small"
                onClick={() => setInfoOpen(true)}
                aria-label="Tra cứu mã lỗi Guardrails"
                sx={{ color: "#5F6368", p: 0.5, "&:hover": { color: "#20BEFF", bgcolor: "#E8F7FF" } }}
              >
                <InfoOutlinedIcon sx={{ fontSize: 19 }} />
              </IconButton>
            </Tooltip>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Nhật ký Input Rail · Context Spotlighting · Output Rail, chi phí Token và chấm điểm FP/FN của AI Assistant ({ws.name}).
          </Typography>
        </Box>
        <Button variant="outlined" size="small" startIcon={<RefreshIcon />} onClick={load}>
          Làm mới
        </Button>
      </Stack>

      <GuardrailGlossaryDialog open={infoOpen} onClose={() => setInfoOpen(false)} />

      {/* 4 Executive KPI Cards */}
      {data && (() => {
        const budgetPct =
          data.summary.daily_budget_usd > 0
            ? Math.min(100, Math.round((data.summary.today_cost_usd / data.summary.daily_budget_usd) * 100))
            : 100;
        const kpis = [
          {
            label: "Tổng lượt chat",
            val: data.summary.total.toLocaleString(),
            sub: `Block Rate: ${data.summary.block_rate_pct}% · Guard P95: ${data.summary.guardrail_p95_ms} ms`,
            color: "#202124",
            iconBg: "#F1F3F4",
            iconColor: "#3C4043",
            accent: "#202124",
            icon: <ForumOutlinedIcon sx={{ fontSize: 19 }} />,
          },
          {
            label: "Passed (Hợp lệ)",
            val: data.summary.passed.toLocaleString(),
            sub: `PII Masked: ${data.summary.masked_count} · Spotlighting: ${data.summary.context_masked_count}`,
            color: "#137333",
            iconBg: "#E6F4EA",
            iconColor: "#137333",
            accent: "#137333",
            icon: <VerifiedUserOutlinedIcon sx={{ fontSize: 19 }} />,
          },
          {
            label: "Đánh giá FP / FN",
            val: `${data.summary.fp_count} / ${data.summary.fn_count}`,
            sub: `FP Rate: ${data.summary.fp_rate_pct}% · Đã review: ${data.summary.reviewed_count}`,
            color: "#0077B6",
            iconBg: "#E8F7FF",
            iconColor: "#0089C4",
            accent: "#20BEFF",
            icon: <FactCheckOutlinedIcon sx={{ fontSize: 19 }} />,
          },
          {
            label: "Ngân sách hôm nay",
            val: `$${data.summary.today_cost_usd.toFixed(4)}`,
            sub: `Max: $${data.summary.daily_budget_usd.toFixed(2)} · ${data.summary.total_tokens.toLocaleString()} tok`,
            color: budgetPct >= 85 ? "#C5221F" : "#202124",
            iconBg: "#FEF7E0",
            iconColor: "#B06000",
            accent: budgetPct >= 85 ? "#C5221F" : "#F29900",
            icon: <PaidOutlinedIcon sx={{ fontSize: 19 }} />,
            progress: budgetPct,
          },
        ];
        return (
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" }, gap: 2 }}>
            {kpis.map((k) => (
              <Card
                key={k.label}
                sx={{
                  borderRadius: "14px",
                  borderColor: "#E4E7EC",
                  transition: "box-shadow 0.16s ease, border-color 0.16s ease",
                  "&:hover": { borderColor: "#C7CDD6", boxShadow: "0 6px 18px rgba(15, 23, 42, 0.06)" },
                }}
              >
                <CardContent sx={{ p: 2.25, "&:last-child": { pb: 2.25 } }}>
                  <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: "block" }}>
                        {k.label}
                      </Typography>
                      <Typography variant="h5" sx={{ mt: 0.5, fontWeight: 800, color: k.color, letterSpacing: "-0.02em", lineHeight: 1.2 }}>
                        {k.val}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        width: 38,
                        height: 38,
                        borderRadius: "10px",
                        bgcolor: k.iconBg,
                        color: k.iconColor,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {k.icon}
                    </Box>
                  </Stack>

                  {"progress" in k && typeof k.progress === "number" && (
                    <Box sx={{ mt: 1.25, mb: 0.75, height: 5, borderRadius: 99, bgcolor: "#F1F3F4", overflow: "hidden" }}>
                      <Box sx={{ width: `${Math.max(2, k.progress)}%`, height: "100%", bgcolor: k.accent, borderRadius: 99 }} />
                    </Box>
                  )}

                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: "progress" in k ? 0.5 : 1.25, fontSize: 11.5 }}>
                    {k.sub}
                  </Typography>
                </CardContent>
              </Card>
            ))}
          </Box>
        );
      })()}

      {/* Filter Bar: Outcome Chips + Multi-select Error Code Filter */}
      <Stack direction="row" useFlexGap sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1.5 }}>
        <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          {(
            [
              ["ALL", `Tất cả (${data?.summary.total ?? 0})`],
              ["PASSED", `Passed (${data?.summary.passed ?? 0})`],
              ["BLOCKED_INPUT", `Input Rail (${data?.summary.blocked_input ?? 0})`],
              ["BLOCKED_OUTPUT", `Output Rail (${data?.summary.blocked_output ?? 0})`],
            ] as const
          ).map(([key, lbl]) => (
            <Chip
              key={key}
              label={lbl}
              clickable
              color={outcome === key ? "primary" : "default"}
              variant={outcome === key ? "filled" : "outlined"}
              onClick={() => setOutcome(key)}
            />
          ))}
        </Stack>

        {data && Object.keys(data.by_category).length > 0 && (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <FormControl size="small" sx={{ minWidth: 250, maxWidth: 340 }}>
              <Select
                multiple
                displayEmpty
                value={catFilters}
                inputProps={{ "aria-label": "Lọc theo mã lỗi" }}
                onChange={(e) => {
                  const val = e.target.value;
                  setCatFilters(typeof val === "string" ? val.split(",") : val);
                }}
                renderValue={(selected) => {
                  if (selected.length === 0) {
                    return (
                      <Typography variant="caption" color="text.secondary">
                        Tất cả mã lỗi ({Object.keys(data.by_category).length} loại)
                      </Typography>
                    );
                  }
                  if (selected.length === 1) {
                    return (
                      <Typography variant="caption" noWrap sx={{ fontFamily: "monospace", fontWeight: 700, fontSize: 11.5 }}>
                        {selected[0]}
                      </Typography>
                    );
                  }
                  return (
                    <Typography variant="caption" sx={{ fontWeight: 700, color: "#C5221F" }}>
                      Đã chọn {selected.length} mã lỗi
                    </Typography>
                  );
                }}
                sx={{ borderRadius: 2.5, bgcolor: "#FFFFFF", fontSize: 12.5 }}
              >
                {Object.entries(data.by_category)
                  .sort((a, b) => b[1] - a[1])
                  .map(([cat, cnt]) => (
                    <MenuItem key={cat} value={cat} sx={{ py: 0.5 }}>
                      <Checkbox size="small" checked={catFilters.includes(cat)} sx={{ p: 0.5, mr: 1 }} />
                      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", width: "100%", gap: 1.5 }}>
                        <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 600, fontSize: 11.5 }}>
                          {cat}
                        </Typography>
                        <Box
                          component="span"
                          sx={{
                            px: 0.85,
                            py: 0.1,
                            borderRadius: 99,
                            fontSize: 10.5,
                            fontWeight: 800,
                            bgcolor: "#FCE8E6",
                            color: "#C5221F",
                            flexShrink: 0,
                          }}
                        >
                          {cnt}
                        </Box>
                      </Stack>
                    </MenuItem>
                  ))}
              </Select>
            </FormControl>
            {catFilters.length > 0 && (
              <Button size="small" variant="text" onClick={() => setCatFilters([])} sx={{ fontSize: 12, px: 1 }}>
                Xóa lọc
              </Button>
            )}
          </Stack>
        )}
      </Stack>

      {/* Paginated Traces Table */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: "hidden" }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow
                sx={{
                  bgcolor: "#F8F9FA",
                  "& th": {
                    py: 1.75,
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: "#3C4043",
                    whiteSpace: "nowrap",
                    borderBottom: "1px solid #DADCE0",
                  },
                }}
              >
                <TableCell>Trace ID / User</TableCell>
                <TableCell>Câu hỏi (đã ẩn PII)</TableCell>
                <TableCell align="right">Tokens</TableCell>
                <TableCell align="right">Chi phí ($)</TableCell>
                <TableCell>Kết quả / Review</TableCell>
                <TableCell align="right">Latency</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {pagedTraces.map((tr) => {
                const rBadge = reviewBadge(tr.review_label);
                const toks = (tr.prompt_tokens || 0) + (tr.completion_tokens || 0);
                return (
                  <TableRow key={tr.trace_id} hover onClick={() => setSelectedTraceId(tr.trace_id)} sx={{ cursor: "pointer", "& td": { py: 1.25 } }}>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 700, display: "block" }}>
                        {tr.trace_id}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {tr.user_name || tr.user_id}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 320 }}>
                      <Typography variant="body2" noWrap title={tr.prompt_sanitized} sx={{ fontSize: 12.5 }}>
                        {tr.prompt_sanitized}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      {toks > 0 ? (
                        <Box>
                          <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 700, color: "#202124", display: "block" }}>
                            {toks.toLocaleString()} tok
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10.5 }}>
                            In: {(tr.prompt_tokens || 0).toLocaleString()} · Out: {(tr.completion_tokens || 0).toLocaleString()}
                          </Typography>
                        </Box>
                      ) : (
                        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }}>
                          0 tok
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      {toks > 0 ? (
                        <Chip
                          size="small"
                          label={`$${tr.cost_usd.toFixed(6)}`}
                          sx={{ height: 22, fontSize: 10.5, fontFamily: "monospace", bgcolor: "#E8F7FF", color: "#006994" }}
                        />
                      ) : (
                        <Chip size="small" label="$0.00" color="success" variant="outlined" sx={{ height: 22, fontSize: 10.5, fontFamily: "monospace" }} />
                      )}
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.5}>
                        {tr.blocked_category ? (
                          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", color: "error.main" }}>
                            <ShieldOutlinedIcon sx={{ fontSize: 14 }} />
                            <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                              {tr.blocked_category}
                            </Typography>
                          </Stack>
                        ) : (
                          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", color: "success.main" }}>
                            <VerifiedUserOutlinedIcon sx={{ fontSize: 14 }} />
                            <Typography variant="caption" sx={{ fontWeight: 700 }}>
                              PASSED
                            </Typography>
                          </Stack>
                        )}
                        {rBadge && <Chip size="small" label={rBadge.text} color={rBadge.color} variant="outlined" sx={{ height: 18, fontSize: 10, width: "fit-content" }} />}
                      </Stack>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 600, display: "block" }}>
                        {tr.latency_ms} ms
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10.5 }}>
                        Rail: {tr.guardrail_latency_ms} ms
                      </Typography>
                    </TableCell>
                  </TableRow>
                );
              })}
              {traces.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 5, color: "text.secondary" }}>
                    Chưa có lượt chat nào. Hãy thử hỏi AI Assistant ở cột bên phải!
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <Divider />
        <TablePagination
          component="div"
          count={traces.length}
          page={page}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[10, 20, 50]}
          labelRowsPerPage="Số dòng / trang:"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} trong ${count}`}
        />
      </Paper>

      <TraceDetailDialog
        trace={selectedTrace}
        canReview={canReview}
        onClose={() => setSelectedTraceId(null)}
        onReview={submitReview}
      />
    </Stack>
  );
};
