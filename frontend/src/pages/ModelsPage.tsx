import React, { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import ViewInArOutlinedIcon from "@mui/icons-material/ViewInArOutlined";
import { apiFetch } from "../api";
import { Dataset, MLModel, Notebook, TrainingJob, Workspace } from "../types";

export const ModelsPage: React.FC<{
  ws: Workspace;
  query: string;
  onProposeModel: (m: MLModel) => void;
}> = ({ ws, query, onProposeModel }) => {
  const [tab, setTab] = useState(0);
  const [models, setModels] = useState<MLModel[]>([]);
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [raiModel, setRaiModel] = useState<MLModel | null>(null);

  // Quick Experiment / Hyperparam Run form inside Tab 2
  const [newJobOpen, setNewJobOpen] = useState(false);
  const [jName, setJName] = useState("");
  const [jDs, setJDs] = useState("");
  const [jNb, setJNb] = useState("");
  const [jLr, setJLr] = useState(0.035);
  const [jDepth, setJDepth] = useState(7);
  const [jTrees, setJTrees] = useState(600);
  const [running, setRunning] = useState(false);

  const load = () => {
    apiFetch<MLModel[]>(`/api/workspaces/${ws.id}/models`).then(setModels).catch(() => {});
    apiFetch<TrainingJob[]>(`/api/workspaces/${ws.id}/jobs`).then(setJobs).catch(() => {});
    apiFetch<Dataset[]>(`/api/workspaces/${ws.id}/datasets`)
      .then((d) => {
        setDatasets(d);
        if (d.length && !jDs) setJDs(d[0].id);
      })
      .catch(() => {});
    apiFetch<Notebook[]>(`/api/workspaces/${ws.id}/notebooks`)
      .then((n) => {
        setNotebooks(n);
        if (n.length && !jNb) setJNb(n[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [ws.id]);

  const runJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    try {
      await apiFetch(`/api/workspaces/${ws.id}/jobs`, {
        method: "POST",
        body: JSON.stringify({
          name: jName || `exp-${ws.pnl}-sweep-${Math.floor(10 + Math.random() * 89)}`,
          dataset_id: jDs || null,
          notebook_id: jNb || null,
          framework: "XGBoost 2.1",
          hyperparams: { learning_rate: jLr, max_depth: jDepth, n_estimators: jTrees },
          auto_register_model: false,
        }),
      });
      setNewJobOpen(false);
      setJName("");
      load();
    } finally {
      setRunning(false);
    }
  };

  const registerJob = async (jobId: string) => {
    await apiFetch(`/api/workspaces/${ws.id}/jobs/${jobId}/register`, { method: "POST" });
    load();
    setTab(0);
  };

  const filtered = models.filter(
    (m) => !query || m.name.toLowerCase().includes(query) || m.framework.toLowerCase().includes(query)
  );

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5">Models &amp; Training Jobs</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Model Registry kèm <strong>Lineage</strong>, <strong>Responsible AI Scorecard</strong> và lịch sử <strong>Training Jobs / Experiments</strong> của team <strong>{ws.name}</strong>.
          </Typography>
        </Box>
        {tab === 1 && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNewJobOpen((v) => !v)}>
            Run Experiment Job
          </Button>
        )}
      </Stack>

      <Paper variant="outlined" sx={{ borderRadius: "12px", px: 1 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label={`Model Registry (${models.length})`} />
          <Tab label={`Training Jobs & Experiments (${jobs.length})`} />
        </Tabs>
      </Paper>

      {/* TAB 0: MODEL REGISTRY WITH LINEAGE & RAI SCORECARD */}
      {tab === 0 && (
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 2 }}>
          {filtered.map((m) => {
            const rai = m.rai_scorecard;
            return (
              <Card key={m.id} sx={{ minWidth: 0, "&:hover": { borderColor: "#BDC1C6", boxShadow: "0 4px 12px rgba(60,64,67,0.08)" } }}>
                <CardContent>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
                    <Stack direction="row" spacing={1.25} sx={{ alignItems: "center", minWidth: 0, flex: 1 }}>
                      <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: "#F1F3F4", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <ViewInArOutlinedIcon fontSize="small" />
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Typography variant="subtitle2" sx={{ fontFamily: "monospace", wordBreak: "break-word" }}>{m.name}</Typography>
                          <Chip size="small" label={`v${m.version}`} sx={{ height: 20, fontSize: 10.5, flexShrink: 0 }} />
                        </Stack>
                        <Typography variant="caption" color="text.secondary">{m.framework} · {m.task}</Typography>
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                      {rai?.overall_status && (
                        <Chip
                          size="small"
                          variant="outlined"
                          color={rai.overall_status === "PASS" ? "success" : "warning"}
                          label={`RAI ${rai.overall_status}`}
                          sx={{ height: 22, fontSize: 10, fontWeight: 700 }}
                        />
                      )}
                      <Chip
                        size="small"
                        label={m.stage.toUpperCase()}
                        color={m.stage === "production" ? "success" : m.stage === "staging" ? "warning" : "default"}
                        sx={{ height: 22, fontSize: 10.5 }}
                      />
                    </Stack>
                  </Stack>

                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25, fontSize: 12.5 }}>
                    {m.description}
                  </Typography>

                  <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 1.25 }}>
                    {Object.entries(m.metrics).map(([k, v]) => (
                      <Chip key={k} size="small" variant="outlined" label={`${k}: ${v}`} sx={{ fontFamily: "monospace", fontSize: 11 }} />
                    ))}
                  </Stack>

                  {/* Azure ML Lineage Strip */}
                  <Paper variant="outlined" sx={{ mt: 1.5, p: 1.15, borderRadius: "10px", bgcolor: "#F8F9FA" }}>
                    <Stack direction="row" spacing={0.6} sx={{ alignItems: "center", mb: 0.5 }}>
                      <AccountTreeOutlinedIcon sx={{ fontSize: 14, color: "#006994" }} />
                      <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 11, color: "#3C4043" }}>
                        Lineage (Truy xuất nguồn gốc)
                      </Typography>
                    </Stack>
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace", fontSize: 10.8, display: "block", lineHeight: 1.5 }}>
                      {m.dataset_name ? `${m.dataset_name} (${m.dataset_version || "v1.0"})` : "Dataset —"} →{" "}
                      {m.notebook_title ? `${m.notebook_title} (v${m.notebook_version || 1})` : "Notebook —"} →{" "}
                      {m.training_job_name || "Job —"} →{" "}
                      <strong>{m.endpoint_name || "Chưa deploy"}</strong>
                    </Typography>
                  </Paper>

                  <Divider sx={{ my: 1.5 }} />
                  <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                    <Button
                      size="small"
                      variant="text"
                      startIcon={<VerifiedUserOutlinedIcon sx={{ fontSize: 16 }} />}
                      onClick={() => setRaiModel(m)}
                      sx={{ textTransform: "none", fontSize: 12 }}
                    >
                      RAI Scorecard
                    </Button>
                    <Button size="small" variant="outlined" startIcon={<SendOutlinedIcon />} onClick={() => onProposeModel(m)}>
                      Đề xuất duyệt
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
        </Box>
      )}

      {/* TAB 1: TRAINING JOBS & EXPERIMENT COMPARISON */}
      {tab === 1 && (
        <Stack spacing={2.25}>
          {newJobOpen && (
            <Card sx={{ bgcolor: "#F8F9FA", borderColor: "#20BEFF" }}>
              <CardContent component="form" onSubmit={runJob}>
                <Typography variant="subtitle2" sx={{ mb: 1.5 }}>Chạy thử nghiệm Training Job / Hyperparameter Sweep mới</Typography>
                <Stack spacing={1.5}>
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.5fr 1fr 1fr" }, gap: 1.5 }}>
                    <TextField size="small" label="Tên Run" placeholder={`exp-${ws.pnl}-tuning`} value={jName} onChange={(e) => setJName(e.target.value)} sx={{ bgcolor: "#FFF" }} />
                    <FormControl size="small" sx={{ bgcolor: "#FFF" }}>
                      <InputLabel>Dataset</InputLabel>
                      <Select value={jDs} label="Dataset" onChange={(e) => setJDs(e.target.value)}>
                        {datasets.map((d) => <MenuItem key={d.id} value={d.id}>{d.name} ({d.version || "v1.0"})</MenuItem>)}
                      </Select>
                    </FormControl>
                    <FormControl size="small" sx={{ bgcolor: "#FFF" }}>
                      <InputLabel>Notebook</InputLabel>
                      <Select value={jNb} label="Notebook" onChange={(e) => setJNb(e.target.value)}>
                        {notebooks.map((n) => <MenuItem key={n.id} value={n.id}>{n.title}</MenuItem>)}
                      </Select>
                    </FormControl>
                  </Box>
                  <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 1.5, alignItems: "center" }}>
                    <TextField size="small" type="number" label="learning_rate" value={jLr} onChange={(e) => setJLr(Number(e.target.value))} slotProps={{ htmlInput: { step: 0.005 } }} sx={{ bgcolor: "#FFF" }} />
                    <TextField size="small" type="number" label="max_depth" value={jDepth} onChange={(e) => setJDepth(Number(e.target.value))} sx={{ bgcolor: "#FFF" }} />
                    <TextField size="small" type="number" label="n_estimators" value={jTrees} onChange={(e) => setJTrees(Number(e.target.value))} sx={{ bgcolor: "#FFF" }} />
                    <Button type="submit" variant="contained" disabled={running} startIcon={<PlayArrowIcon />}>
                      {running ? "Running..." : "Chạy Job"}
                    </Button>
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          )}

          {/* Experiment Run Metrics Visualization */}
          {jobs.length > 0 && (
            <Card>
              <CardContent>
                <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
                  So sánh Run Metrics giữa các Training Jobs (Visualize Run Metrics)
                </Typography>
                <Stack spacing={1.25}>
                  {jobs.slice(0, 6).map((j) => {
                    const r2 = Number(j.metrics?.r2 ?? j.metrics?.auc ?? 0.85);
                    return (
                      <Box key={j.id}>
                        <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.4 }}>
                          <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                            {j.name} ({j.framework})
                          </Typography>
                          <Typography variant="caption" sx={{ fontFamily: "monospace" }}>
                            {Object.entries(j.metrics || {}).map(([k, v]) => `${k}=${v}`).join(" · ")} ({j.duration_s}s)
                          </Typography>
                        </Stack>
                        <LinearProgress
                          variant="determinate"
                          value={Math.min(100, Math.round(r2 * 100))}
                          sx={{ height: 7, borderRadius: 4, bgcolor: "#ECEFF1", "& .MuiLinearProgress-bar": { bgcolor: j.registered_model_id ? "#137333" : "#20BEFF" } }}
                        />
                      </Box>
                    );
                  })}
                </Stack>
              </CardContent>
            </Card>
          )}

          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: "14px" }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: "#F8F9FA" }}>
                  <TableCell sx={{ fontWeight: 700 }}>Job / Experiment</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Dataset &amp; Notebook</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Hyperparameters</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Metrics</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Model Registry</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {jobs.map((j) => (
                  <TableRow key={j.id} hover>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontFamily: "monospace", fontWeight: 700, fontSize: "0.78rem" }}>{j.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{j.environment}</Typography>
                    </TableCell>
                    <TableCell sx={{ fontSize: "0.78rem" }}>
                      {j.dataset_name || "—"} ({j.dataset_version || "v1.0"})
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{j.notebook_title || "—"}</Typography>
                    </TableCell>
                    <TableCell sx={{ fontFamily: "monospace", fontSize: "0.72rem" }}>
                      {Object.entries(j.hyperparams || {}).map(([k, v]) => `${k}=${v}`).join(", ")}
                    </TableCell>
                    <TableCell sx={{ fontFamily: "monospace", fontSize: "0.75rem", fontWeight: 700 }}>
                      {Object.entries(j.metrics || {}).map(([k, v]) => `${k}=${v}`).join(" · ")}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      {j.registered_model_id ? (
                        <Chip size="small" color="success" label={`${j.registered_model_name || "Model"} v${j.registered_model_version || ""}`} sx={{ fontFamily: "monospace", fontSize: 11 }} />
                      ) : (
                        <Button size="small" variant="outlined" onClick={() => registerJob(j.id)}>
                          Register Model
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      )}

      {/* Responsible AI Scorecard Dialog */}
      <Dialog
        open={Boolean(raiModel)}
        onClose={() => setRaiModel(null)}
        maxWidth="sm"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: "16px" } } }}
      >
        {raiModel && (
          <>
            <DialogTitle sx={{ borderBottom: "1px solid #E8EAED", pb: 1.5 }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                <Box>
                  <Typography variant="h6" sx={{ fontSize: "1.05rem" }}>
                    Responsible AI Scorecard — {raiModel.name} v{raiModel.version}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Fairness · Feature Importance ({raiModel.rai_scorecard?.explainability_method || "SHAP"}) · Governance Checks
                  </Typography>
                </Box>
                <IconButton size="small" onClick={() => setRaiModel(null)}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>
            </DialogTitle>
            <DialogContent sx={{ pt: 2.5, pb: 3 }}>
              <Stack spacing={2}>
                <Stack spacing={1}>
                  {(raiModel.rai_scorecard?.checks || []).map((ck) => (
                    <Alert key={ck.name} severity={ck.status === "PASS" ? "success" : "warning"} sx={{ py: 0.35, borderRadius: "10px", fontSize: "0.8rem" }}>
                      <strong>{ck.name}:</strong> {ck.detail}
                    </Alert>
                  ))}
                </Stack>
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Top Feature Importance (Business Explainability)
                  </Typography>
                  <Stack spacing={1}>
                    {(raiModel.rai_scorecard?.feature_importance || []).map((fi) => (
                      <Box key={fi.feature}>
                        <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.3 }}>
                          <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 700 }}>{fi.feature}</Typography>
                          <Typography variant="caption" sx={{ fontFamily: "monospace" }}>{Math.round(fi.weight * 100)}%</Typography>
                        </Stack>
                        <LinearProgress variant="determinate" value={Math.round(fi.weight * 100)} sx={{ height: 7, borderRadius: 4, bgcolor: "#ECEFF1" }} />
                      </Box>
                    ))}
                  </Stack>
                </Box>
              </Stack>
            </DialogContent>
          </>
        )}
      </Dialog>
    </Stack>
  );
};
