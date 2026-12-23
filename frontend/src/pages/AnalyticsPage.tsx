import React, { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import LinkIcon from "@mui/icons-material/Link";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import ReplayIcon from "@mui/icons-material/Replay";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import { apiFetch } from "../api";
import { Workspace, WorkspaceStats } from "../types";
import {
  AuditChainDialog,
  GENESIS_HASH,
  formatAuditDetail,
  formatAuditTime,
  getAuditActionStyle,
  shortHash,
} from "./AuditChainDialog";

export const AnalyticsPage: React.FC<{ ws: Workspace }> = ({ ws }) => {
  const [stats, setStats] = useState<WorkspaceStats | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [retrainSent, setRetrainSent] = useState<string | null>(null);

  const loadStats = () => {
    apiFetch<WorkspaceStats>(`/api/workspaces/${ws.id}/stats`)
      .then(setStats)
      .catch(() => {});
  };

  useEffect(() => {
    setRetrainSent(null);
    loadStats();
  }, [ws.id]);

  const triggerRetrainProposal = async (ep: WorkspaceStats["by_endpoint"][number]) => {
    await apiFetch(`/api/workspaces/${ws.id}/proposals`, {
      method: "POST",
      body: JSON.stringify({
        title: `Auto-Retrain ${ep.model_name} do Data Drift PSI=${(ep.data_drift_psi ?? 0).toFixed(2)}`,
        type: "retrain",
        description: `Phát hiện Data Drift trên endpoint ${ep.name} (PSI = ${(ep.data_drift_psi ?? 0).toFixed(2)} ≥ 0.20, Error Rate = ${ep.error_rate_pct ?? 0.1}%). Đề xuất huấn luyện lại với dữ liệu mới nhất.`,
        model_id: ep.model_id || null,
        source: "manual",
      }),
    });
    setRetrainSent(ep.name);
    loadStats();
  };

  if (!stats) {
    return (
      <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 6 }}>
        Đang tải thống kê...
      </Typography>
    );
  }

  const days = stats.daily_calls;
  const maxCalls = Math.max(10, ...days.map((d) => d.calls));
  const stepX = days.length > 1 ? 540 / (days.length - 1) : 0;
  const poly = days.map((d, i) => `${44 + i * stepX},${142 - (d.calls / maxCalls) * 116}`).join(" ");
  const previewAudit = stats.recent_audit.slice(0, 8);

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5">Analytics</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Thống kê lượt gọi Inference, độ trễ và sổ cái kiểm toán WORM của team <strong>{ws.name}</strong>.
          </Typography>
        </Box>
        <Tooltip title="Bấm để mở sổ cái WORM Audit Chain (SHA-256)">
          <Chip
            icon={<LockOutlinedIcon />}
            label={`Audit Chain ${stats.audit_chain.valid ? `Verified (${stats.audit_chain.checked})` : "Broken"}`}
            color={stats.audit_chain.valid ? "success" : "error"}
            size="small"
            onClick={() => setAuditOpen(true)}
            sx={{
              cursor: "pointer",
              fontWeight: 600,
              px: 0.5,
              transition: "transform 0.12s ease, box-shadow 0.12s ease",
              "&:hover": {
                transform: "translateY(-1px)",
                boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
              },
            }}
          />
        </Tooltip>
      </Stack>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(6, 1fr)" }, gap: 2 }}>
        {[
          ["Datasets", stats.counts.datasets],
          ["Models", stats.counts.models],
          ["Notebooks", stats.counts.notebooks],
          ["Active APIs", stats.counts.endpoints],
          ["Total Calls", stats.counts.total_inferences],
          ["Pending", stats.counts.pending_proposals],
        ].map(([label, val]) => (
          <Card key={String(label)}>
            <CardContent sx={{ py: 2 }}>
              <Typography variant="caption" color="text.secondary">{label}</Typography>
              <Typography variant="h5" sx={{ mt: 0.5 }}>{val}</Typography>
            </CardContent>
          </Card>
        ))}
      </Box>

      <Card>
        <CardContent>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 1.5 }}>
            <Typography variant="subtitle2">Daily Inference Calls</Typography>
            <Typography variant="caption" color="text.secondary">Last 7 days</Typography>
          </Stack>
          <svg viewBox="0 0 620 172" style={{ width: "100%", height: 180 }}>
            {[1, 0.66, 0.33, 0].map((ratio) => {
              const y = 142 - ratio * 116;
              return (
                <g key={ratio}>
                  <line x1="44" y1={y} x2="600" y2={y} stroke="#E8EAED" strokeWidth="1" />
                  <text x="8" y={y + 3} fontSize="10" fill="#80868B">{Math.round(maxCalls * ratio)}</text>
                </g>
              );
            })}
            {days.length > 1 && (
              <polyline fill="none" stroke="#20BEFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={poly} />
            )}
            {days.map((d, i) => {
              const x = 44 + i * stepX;
              const y = 142 - (d.calls / maxCalls) * 116;
              return (
                <g key={d.day}>
                  <circle cx={x} cy={y} r="4" fill="#202124" stroke="#ffffff" strokeWidth="1.5" />
                  <text x={x - 14} y="164" fontSize="10" fill="#80868B">{d.day.slice(5)}</text>
                </g>
              );
            })}
          </svg>
        </CardContent>
      </Card>

      {stats.by_endpoint
        .filter((e) => (e.data_drift_psi ?? 0) >= 0.2)
        .map((e) => (
          <Alert
            key={e.name}
            severity="warning"
            sx={{ borderRadius: "12px" }}
            action={
              <Button
                size="small"
                variant="contained"
                color="warning"
                disabled={retrainSent === e.name}
                startIcon={<ReplayIcon sx={{ fontSize: 16 }} />}
                onClick={() => triggerRetrainProposal(e)}
                sx={{ whiteSpace: "nowrap" }}
              >
                {retrainSent === e.name ? "Đã gửi đề xuất Retrain" : "Tạo đề xuất Retrain"}
              </Button>
            }
          >
            <strong>Cảnh báo Data Drift trên `{e.name}`:</strong> PSI = <strong>{(e.data_drift_psi ?? 0).toFixed(2)}</strong> vượt ngưỡng 0.20 (Error Rate: {e.error_rate_pct ?? 0.1}%). Khép vòng ML Lifecycle bằng cách gửi đề xuất huấn luyện lại sang trang Proposals.
          </Alert>
        ))}

      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: "14px" }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: "#F8F9FA" }}>
              <TableCell sx={{ fontWeight: 700, py: 1.4, whiteSpace: "nowrap" }}>Endpoint</TableCell>
              <TableCell sx={{ fontWeight: 700, py: 1.4, whiteSpace: "nowrap" }}>Model</TableCell>
              <TableCell sx={{ fontWeight: 700, py: 1.4, whiteSpace: "nowrap" }}>Traffic</TableCell>
              <TableCell sx={{ fontWeight: 700, py: 1.4, whiteSpace: "nowrap" }}>Calls</TableCell>
              <TableCell sx={{ fontWeight: 700, py: 1.4, whiteSpace: "nowrap" }}>Avg Latency</TableCell>
              <TableCell sx={{ fontWeight: 700, py: 1.4, whiteSpace: "nowrap" }}>Error Rate</TableCell>
              <TableCell sx={{ fontWeight: 700, py: 1.4, whiteSpace: "nowrap" }}>Data Drift (PSI)</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {stats.by_endpoint.map((e) => {
              const psi = e.data_drift_psi ?? 0.08;
              const driftHigh = psi >= 0.2;
              return (
                <TableRow key={e.name} hover>
                  <TableCell sx={{ fontFamily: "monospace", fontWeight: 600 }}>{e.name}</TableCell>
                  <TableCell>{e.model_name} v{e.model_version}</TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: "0.78rem" }}>{e.canary_pct ?? 100}%</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{e.calls}</TableCell>
                  <TableCell>{e.avg_latency_ms ?? 0} ms</TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: "0.78rem" }}>{e.error_rate_pct ?? 0.12}%</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      color={driftHigh ? "error" : "success"}
                      label={`${psi.toFixed(2)} ${driftHigh ? "· Drift!" : "· Ổn định"}`}
                      sx={{ height: 22, fontSize: "0.7rem", fontWeight: 700, fontFamily: "monospace" }}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      {/* WORM Audit Log (SHA-256) Ledger */}
      <Paper variant="outlined" sx={{ borderRadius: "14px", overflow: "hidden" }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{
            px: 2.25,
            py: 1.75,
            bgcolor: "#FAFBFC",
            borderBottom: "1px solid #E8EAED",
            alignItems: { sm: "center" },
            justifyContent: "space-between",
          }}
        >
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
            <VerifiedUserOutlinedIcon
              fontSize="small"
              sx={{ color: stats.audit_chain.valid ? "#15803D" : "#B91C1C" }}
            />
            <Box>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  WORM Audit Chain (SHA-256)
                </Typography>
                {stats.audit_chain.head && (
                  <Typography
                    variant="caption"
                    sx={{
                      px: 0.9,
                      py: 0.2,
                      borderRadius: "6px",
                      bgcolor: "#ECFDF5",
                      color: "#065F46",
                      border: "1px solid #A7F3D0",
                      fontFamily: "monospace",
                      fontSize: "0.71rem",
                    }}
                  >
                    Head: {stats.audit_chain.head.slice(0, 12)}…
                  </Typography>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary">
                Chuỗi băm liên hoàn <code>prev_hash → hash</code> ghi nhận hành động quản trị & phê duyệt, chống sửa/xóa log.
              </Typography>
            </Box>
          </Stack>

          <Button
            size="small"
            variant="outlined"
            endIcon={<OpenInNewIcon sx={{ fontSize: 15 }} />}
            onClick={() => setAuditOpen(true)}
            sx={{ borderRadius: "8px", textTransform: "none", fontWeight: 600, flexShrink: 0 }}
          >
            Xem sổ cái ({stats.recent_audit.length})
          </Button>
        </Stack>

        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: "#F8F9FA" }}>
                <TableCell sx={{ fontWeight: 700, py: 1.25, width: 64, whiteSpace: "nowrap" }}>#Seq</TableCell>
                <TableCell sx={{ fontWeight: 700, py: 1.25, minWidth: 128, whiteSpace: "nowrap" }}>Thời gian</TableCell>
                <TableCell sx={{ fontWeight: 700, py: 1.25, minWidth: 165, whiteSpace: "nowrap" }}>Người thực hiện</TableCell>
                <TableCell sx={{ fontWeight: 700, py: 1.25, minWidth: 185, whiteSpace: "nowrap" }}>Hành động</TableCell>
                <TableCell sx={{ fontWeight: 700, py: 1.25, minWidth: 160, whiteSpace: "nowrap" }}>Chi tiết</TableCell>
                <TableCell sx={{ fontWeight: 700, py: 1.25, minWidth: 215, whiteSpace: "nowrap" }}>prev_hash → hash</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {previewAudit.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 3, color: "text.secondary" }}>
                    Chưa có bản ghi kiểm toán nào trong workspace này.
                  </TableCell>
                </TableRow>
              ) : (
                previewAudit.map((row, idx) => {
                  const style = getAuditActionStyle(row.action);
                  const olderRow = previewAudit[idx + 1];
                  const isLinked = Boolean(olderRow && row.prev_hash && row.prev_hash === olderRow.hash);
                  return (
                    <TableRow
                      key={row.seq}
                      hover
                      onClick={() => setAuditOpen(true)}
                      sx={{ cursor: "pointer" }}
                    >
                      <TableCell sx={{ fontFamily: "monospace", fontWeight: 700, color: "#374151" }}>
                        #{row.seq}
                      </TableCell>
                      <TableCell sx={{ fontSize: "0.78rem", color: "text.secondary", whiteSpace: "nowrap" }}>
                        {formatAuditTime(row.created_at)}
                      </TableCell>
                      <TableCell sx={{ fontSize: "0.82rem", fontWeight: 600, whiteSpace: "nowrap" }}>
                        {row.actor_name || row.actor_id}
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
                      <TableCell sx={{ fontSize: "0.78rem", color: "#4B5563", maxWidth: 240 }}>
                        <Box sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {formatAuditDetail(row.detail)}
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                          <Box
                            component="span"
                            sx={{
                              px: 0.65,
                              py: 0.2,
                              borderRadius: "4px",
                              bgcolor: row.prev_hash === GENESIS_HASH ? "#EEF2FF" : "#F3F4F6",
                              color: row.prev_hash === GENESIS_HASH ? "#4338CA" : "#4B5563",
                              fontFamily: "monospace",
                              fontSize: "0.7rem",
                              fontWeight: 600,
                            }}
                          >
                            {shortHash(row.prev_hash, 7)}
                          </Box>
                          <LinkIcon sx={{ fontSize: 13, color: isLinked ? "#16A34A" : "#9CA3AF" }} />
                          <Box
                            component="span"
                            sx={{
                              px: 0.65,
                              py: 0.2,
                              borderRadius: "4px",
                              bgcolor: "#ECFDF5",
                              color: "#065F46",
                              border: "1px solid #A7F3D0",
                              fontFamily: "monospace",
                              fontSize: "0.7rem",
                              fontWeight: 700,
                            }}
                          >
                            {shortHash(row.hash, 9)}
                          </Box>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <AuditChainDialog
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        workspaceName={ws.name}
        auditChain={stats.audit_chain}
        entries={stats.recent_audit}
      />
    </Stack>
  );
};
