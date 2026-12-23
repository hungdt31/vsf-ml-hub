import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import AssignmentTurnedInOutlinedIcon from "@mui/icons-material/AssignmentTurnedInOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutlined";
import HighlightOffIcon from "@mui/icons-material/HighlightOff";
import { apiFetch } from "../api";
import { MLModel, Proposal, Workspace } from "../types";

const PROPOSAL_TYPE_LABELS: Record<Proposal["type"], string> = {
  deploy_model: "Triển khai Production",
  retrain: "Huấn luyện lại",
  new_model: "Phát triển Model mới",
  retire_model: "Ngừng Model",
  dataset_request: "Yêu cầu Dataset",
  other: "Đề xuất khác",
};

export const ProposalsPage: React.FC<{
  ws: Workspace;
  prefillModel: MLModel | null;
  onClearPrefill: () => void;
  openCreateSignal?: number;
  refreshKey: number;
  onChanged: () => void;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ ws, prefillModel, onClearPrefill, openCreateSignal, refreshKey, onChanged, onToast }) => {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [models, setModels] = useState<MLModel[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [ptype, setPtype] = useState<Proposal["type"]>("deploy_model");
  const [desc, setDesc] = useState("");
  const [modelId, setModelId] = useState<string>("");
  const [comments, setComments] = useState<Record<string, string>>({});

  const canReview = ws.my_role === "lead" || ws.my_role === "admin";

  const load = () => {
    apiFetch<Proposal[]>(`/api/workspaces/${ws.id}/proposals`).then(setProposals).catch(() => {});
    apiFetch<MLModel[]>(`/api/workspaces/${ws.id}/models`).then(setModels).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [ws.id, refreshKey]);

  useEffect(() => {
    if (openCreateSignal) setShowForm(true);
  }, [openCreateSignal]);

  useEffect(() => {
    if (prefillModel) {
      setShowForm(true);
      setPtype(prefillModel.stage === "staging" ? "deploy_model" : "retrain");
      setModelId(prefillModel.id);
      setTitle(
        prefillModel.stage === "staging"
          ? `Triển khai ${prefillModel.name} v${prefillModel.version} lên production`
          : `Huấn luyện lại ${prefillModel.name} v${prefillModel.version}`
      );
      setDesc(`Đề xuất cho model ${prefillModel.name} v${prefillModel.version} (${prefillModel.framework}).`);
      onClearPrefill();
    }
  }, [prefillModel]);

  const submitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/workspaces/${ws.id}/proposals`, {
        method: "POST",
        body: JSON.stringify({ title, type: ptype, description: desc, model_id: modelId || null, source: "manual" }),
      });
      setTitle("");
      setDesc("");
      setModelId("");
      setShowForm(false);
      onToast("ok", "Đã gửi đề xuất! Chờ Trưởng nhóm duyệt.");
      load();
      onChanged();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi");
    }
  };

  const review = async (pid: string, decision: "approved" | "rejected") => {
    try {
      const res = await apiFetch<{ effect: string | null }>(
        `/api/workspaces/${ws.id}/proposals/${pid}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            decision,
            comment: comments[pid] || (decision === "approved" ? "Đồng ý triển khai." : "Cần bổ sung đánh giá."),
          }),
        }
      );
      onToast("ok", res.effect || (decision === "approved" ? "Đã duyệt đề xuất." : "Đã từ chối đề xuất."));
      load();
      onChanged();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Không có quyền duyệt");
    }
  };

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5">Proposals</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Nhân viên gửi đề xuất phát triển ML → Trưởng nhóm xem xét và phê duyệt.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setShowForm((v) => !v)}>
          New Proposal
        </Button>
      </Stack>

      {showForm && (
        <Card sx={{ bgcolor: "#F8F9FA" }}>
          <CardContent component="form" onSubmit={submitProposal}>
            <Typography variant="subtitle2" sx={{ mb: 2 }}>Tạo đề xuất mới</Typography>
            <Stack spacing={2}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "2fr 1fr" }, gap: 2 }}>
                <TextField required size="small" label="Tiêu đề đề xuất" value={title} onChange={(e) => setTitle(e.target.value)} />
                <FormControl size="small">
                  <InputLabel>Loại đề xuất</InputLabel>
                  <Select value={ptype} label="Loại đề xuất" onChange={(e) => setPtype(e.target.value as Proposal["type"])}>
                    {Object.entries(PROPOSAL_TYPE_LABELS).map(([k, v]) => (
                      <MenuItem key={k} value={k}>{v}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
              <FormControl size="small" fullWidth>
                <InputLabel>Model liên quan (tùy chọn)</InputLabel>
                <Select value={modelId} label="Model liên quan (tùy chọn)" onChange={(e) => setModelId(e.target.value)}>
                  <MenuItem value="">Không chọn</MenuItem>
                  {models.map((m) => (
                    <MenuItem key={m.id} value={m.id}>{m.name} v{m.version} ({m.stage})</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField required multiline rows={3} size="small" label="Mô tả chi tiết" value={desc} onChange={(e) => setDesc(e.target.value)} />
              <Stack direction="row" spacing={1}>
                <Button type="submit" variant="contained" size="small">Submit Proposal</Button>
                <Button variant="outlined" size="small" onClick={() => setShowForm(false)}>Cancel</Button>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Stack spacing={2}>
        {proposals.map((p) => (
          <Card key={p.id}>
            <CardContent>
              <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 2 }}>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
                    <AssignmentTurnedInOutlinedIcon sx={{ color: "#20BEFF", fontSize: 20, flexShrink: 0 }} />
                    <Typography variant="subtitle1" sx={{ wordBreak: "break-word" }}>{p.title}</Typography>
                    <Chip size="small" label={PROPOSAL_TYPE_LABELS[p.type]} sx={{ height: 22, fontSize: 10.5 }} />
                    {p.source === "copilot" && (
                      <Chip size="small" label="AI Assistant" color="secondary" sx={{ height: 22, fontSize: 10.5 }} />
                    )}
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {p.description}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                    By <strong>{p.author_name}</strong>
                    {p.model_name ? ` · Model: ${p.model_name} v${p.model_version}` : ""}
                  </Typography>
                  {p.model_name && (p.model_metrics || p.model_rai_scorecard) && (
                    <Paper variant="outlined" sx={{ mt: 1.25, p: 1.25, borderRadius: "10px", bgcolor: "#FAFBFC" }}>
                      <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.75 }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: "#006994" }}>
                          RAI Scorecard &amp; Lineage:
                        </Typography>
                        {p.model_rai_scorecard?.overall_status && (
                          <Chip
                            size="small"
                            color={p.model_rai_scorecard.overall_status === "PASS" ? "success" : "warning"}
                            label={`RAI ${p.model_rai_scorecard.overall_status} (Fairness DP: ${p.model_rai_scorecard.fairness_disparity ?? "—"})`}
                            sx={{ height: 20, fontSize: 10.5, fontWeight: 700 }}
                          />
                        )}
                        {p.model_metrics &&
                          Object.entries(p.model_metrics).map(([k, v]) => (
                            <Chip key={k} size="small" variant="outlined" label={`${k}=${v}`} sx={{ height: 20, fontSize: 10.5, fontFamily: "monospace" }} />
                          ))}
                        {p.model_dataset_name && (
                          <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace", fontSize: 10.5 }}>
                            Dataset: {p.model_dataset_name} {p.model_notebook_title ? `· NB: ${p.model_notebook_title}` : ""}
                          </Typography>
                        )}
                      </Stack>
                    </Paper>
                  )}
                </Box>
                <Chip
                  size="small"
                  label={p.status === "pending" ? "Pending" : p.status === "approved" ? "Approved" : "Rejected"}
                  color={p.status === "approved" ? "success" : p.status === "rejected" ? "error" : "warning"}
                  sx={{ flexShrink: 0 }}
                />
              </Stack>

              {p.status === "pending" && canReview && (
                <>
                  <Divider sx={{ my: 2 }} />
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ alignItems: { xs: "stretch", sm: "center" } }}>
                    <TextField
                      size="small"
                      fullWidth
                      placeholder="Nhận xét của Trưởng nhóm..."
                      value={comments[p.id] || ""}
                      onChange={(e) => setComments((c) => ({ ...c, [p.id]: e.target.value }))}
                    />
                    <Stack direction="row" spacing={1} sx={{ flexShrink: 0, justifyContent: "flex-end" }}>
                      <Button
                        variant="contained"
                        size="small"
                        startIcon={<CheckCircleOutlineIcon sx={{ fontSize: 17 }} />}
                        onClick={() => review(p.id, "approved")}
                        sx={{
                          height: 38,
                          px: 2.25,
                          minWidth: 112,
                          flexShrink: 0,
                          bgcolor: "#137333",
                          color: "#FFFFFF",
                          fontWeight: 600,
                          "&:hover": { bgcolor: "#0D5C28" },
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="outlined"
                        color="error"
                        size="small"
                        startIcon={<HighlightOffIcon sx={{ fontSize: 17 }} />}
                        onClick={() => review(p.id, "rejected")}
                        sx={{
                          height: 38,
                          px: 2.25,
                          minWidth: 102,
                          flexShrink: 0,
                          borderColor: "#F2B8B5",
                          color: "#C5221F",
                          bgcolor: "#FFF8F7",
                          fontWeight: 600,
                          "&:hover": { borderColor: "#C5221F", bgcolor: "#FCE8E6" },
                        }}
                      >
                        Reject
                      </Button>
                    </Stack>
                  </Stack>
                </>
              )}

              {p.review_comment && (
                <Paper variant="outlined" sx={{ mt: 2, p: 1.5, bgcolor: "#F8F9FA", borderRadius: 2 }}>
                  <Typography variant="caption">
                    <strong>{p.reviewer_name}:</strong> {p.review_comment}
                  </Typography>
                </Paper>
              )}
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Stack>
  );
};
