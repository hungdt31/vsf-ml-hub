import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import CodeIcon from "@mui/icons-material/Code";
import RocketLaunchOutlinedIcon from "@mui/icons-material/RocketLaunchOutlined";
import { apiFetch } from "../api";
import { JupyterNotebookEditor } from "../components/JupyterNotebookEditor";
import { Dataset, Notebook, Workspace } from "../types";

export const NotebooksPage: React.FC<{
  ws: Workspace;
  query: string;
  openCreateSignal?: number;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ ws, query, openCreateSignal, onToast }) => {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");

  // Submit Training Job dialog (connects Code -> Jobs -> Models!)
  const [jobDialogOpen, setJobDialogOpen] = useState(false);
  const [jobName, setJobName] = useState("");
  const [jobDatasetId, setJobDatasetId] = useState("");
  const [jobFramework, setJobFramework] = useState("XGBoost 2.1");
  const [lr, setLr] = useState(0.04);
  const [maxDepth, setMaxDepth] = useState(7);
  const [nEst, setNEst] = useState(550);
  const [autoReg, setAutoReg] = useState(true);
  const [submittingJob, setSubmittingJob] = useState(false);

  const load = async () => {
    const [nbList, dsList] = await Promise.all([
      apiFetch<Notebook[]>(`/api/workspaces/${ws.id}/notebooks`),
      apiFetch<Dataset[]>(`/api/workspaces/${ws.id}/datasets`),
    ]);
    setNotebooks(nbList);
    setDatasets(dsList);
    if (nbList.length > 0 && (!selectedId || !nbList.some((n) => n.id === selectedId))) {
      setSelectedId(nbList[0].id);
    }
    if (dsList.length > 0 && !jobDatasetId) {
      setJobDatasetId(dsList[0].id);
    }
  };

  useEffect(() => {
    setSelectedId(null);
    load().catch(() => {});
  }, [ws.id]);

  useEffect(() => {
    if (openCreateSignal) setCreating(true);
  }, [openCreateSignal]);

  const current = notebooks.find((n) => n.id === selectedId) || null;

  const createNb = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiFetch<Notebook>(`/api/workspaces/${ws.id}/notebooks`, {
      method: "POST",
      body: JSON.stringify({
        title: newTitle,
        description: newDesc,
        cells: [
          { type: "markdown", source: `# ${newTitle}\n${newDesc}` },
          { type: "code", source: "print('Hello from VSF Jupyter Notebook!')\nfor i in range(1, 4):\n    print(f'Epoch {i}: loss={round(0.45 / i, 3)}')" },
        ],
      }),
    });
    setNewTitle("");
    setNewDesc("");
    setCreating(false);
    await load();
    setSelectedId(created.id);
    onToast("ok", "Đã tạo Notebook mới.");
  };

  const openSubmitJob = () => {
    setJobName(`exp-${ws.pnl}-${Math.floor(100 + Math.random() * 899)}`);
    if (datasets.length > 0 && !jobDatasetId) setJobDatasetId(datasets[0].id);
    setJobDialogOpen(true);
  };

  const submitTrainingJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return;
    setSubmittingJob(true);
    try {
      await apiFetch(`/api/workspaces/${ws.id}/jobs`, {
        method: "POST",
        body: JSON.stringify({
          name: jobName,
          dataset_id: jobDatasetId || null,
          notebook_id: current.id,
          framework: jobFramework,
          environment: current.environment || "python-3.12 · sklearn-1.5 · xgboost-2.1",
          hyperparams: { learning_rate: lr, max_depth: maxDepth, n_estimators: nEst },
          auto_register_model: autoReg,
        }),
      });
      setJobDialogOpen(false);
      onToast(
        "ok",
        autoReg
          ? `Training Job '${jobName}' hoàn tất & đã đăng ký phiên bản Model mới (staging) trong trang Models!`
          : `Training Job '${jobName}' hoàn tất! Vào Models → Training Jobs để so sánh metrics & đăng ký Model.`
      );
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi chạy Training Job");
    } finally {
      setSubmittingJob(false);
    }
  };

  const filtered = notebooks.filter(
    (n) => !query || n.title.toLowerCase().includes(query) || n.description.toLowerCase().includes(query)
  );

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5">Code · Jupyter Notebooks</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Chỉnh sửa, chạy thử nghiệm Python &amp; gửi <strong>Training Job</strong> đăng ký Model cho team <strong>{ws.name}</strong>.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          {current && (
            <Button variant="outlined" color="secondary" startIcon={<RocketLaunchOutlinedIcon />} onClick={openSubmitJob}>
              Submit Training Job
            </Button>
          )}
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating((v) => !v)}>
            New Notebook
          </Button>
        </Stack>
      </Stack>

      {creating && (
        <Card sx={{ bgcolor: "#F8F9FA" }}>
          <CardContent component="form" onSubmit={createNb}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <TextField required size="small" fullWidth label="Tiêu đề notebook" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
              <TextField size="small" fullWidth label="Mô tả ngắn" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
              <Button type="submit" variant="contained" sx={{ px: 3 }}>Create</Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "270px 1fr" }, gap: 2.5, alignItems: "start" }}>
        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: "hidden" }}>
          <List disablePadding>
            {filtered.map((nb) => (
              <ListItemButton
                key={nb.id}
                selected={nb.id === selectedId}
                onClick={() => setSelectedId(nb.id)}
                sx={{
                  borderBottom: 1,
                  borderColor: "divider",
                  "&.Mui-selected": { bgcolor: "#E8F7FF" },
                }}
              >
                <CodeIcon fontSize="small" sx={{ mr: 1.5, color: "#20BEFF" }} />
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                      <Typography variant="subtitle2" noWrap sx={{ flex: 1 }}>{nb.title}</Typography>
                      <Chip size="small" label={`v${nb.code_version || 1}`} sx={{ height: 18, fontSize: 10, fontFamily: "monospace" }} />
                    </Stack>
                  }
                  secondary={`${nb.cells.length} cells · ${nb.environment || "python-3.12"}`}
                  slotProps={{ secondary: { variant: "caption", noWrap: true } }}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>

        {current ? (
          <Stack spacing={1.5}>
            <Paper variant="outlined" sx={{ px: 2, py: 1, borderRadius: "12px", bgcolor: "#FAFBFC" }}>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Chip size="small" label={`Runtime: ${current.environment || "python-3.12 · sklearn-1.5 · xgboost-2.1"}`} sx={{ fontFamily: "monospace", fontSize: 11, bgcolor: "#E8F7FF", color: "#006994" }} />
                  <Chip size="small" variant="outlined" label={`Code Snapshot v${current.code_version || 1}`} sx={{ fontFamily: "monospace", fontSize: 11 }} />
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Bấm <strong>Submit Training Job</strong> để chạy huấn luyện &amp; gắn Lineage sang Model Registry.
                </Typography>
              </Stack>
            </Paper>
            <JupyterNotebookEditor
              workspaceId={ws.id}
              notebook={current}
              onSaved={load}
              onToast={onToast}
            />
          </Stack>
        ) : (
          <Paper variant="outlined" sx={{ p: 6, textAlign: "center", borderRadius: 3 }}>
            <Typography variant="body2" color="text.secondary">
              Chọn một notebook ở bên trái hoặc bấm New Notebook.
            </Typography>
          </Paper>
        )}
      </Box>

      {/* Submit Training Job Dialog */}
      <Dialog
        open={jobDialogOpen}
        onClose={() => setJobDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: "16px" } } }}
      >
        <DialogTitle sx={{ borderBottom: "1px solid #E8EAED", pb: 1.5 }}>
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
            <Box>
              <Typography variant="h6" sx={{ fontSize: "1.05rem" }}>Submit Training Job từ Notebook</Typography>
              <Typography variant="caption" color="text.secondary">
                Nối mạch ML Lifecycle: Dataset + Notebook Snapshot → Training Job → Model Registry
              </Typography>
            </Box>
            <IconButton size="small" onClick={() => setJobDialogOpen(false)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: 2.5, pb: 3 }}>
          <Box component="form" onSubmit={submitTrainingJob}>
          <Stack spacing={2}>
            <TextField required size="small" label="Tên Experiment / Training Job" value={jobName} onChange={(e) => setJobName(e.target.value)} />
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <FormControl size="small">
                <InputLabel>Dataset huấn luyện</InputLabel>
                <Select value={jobDatasetId} label="Dataset huấn luyện" onChange={(e) => setJobDatasetId(e.target.value)}>
                  {datasets.map((d) => (
                    <MenuItem key={d.id} value={d.id}>{d.name} ({d.version || "v1.0"})</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Framework</InputLabel>
                <Select value={jobFramework} label="Framework" onChange={(e) => setJobFramework(e.target.value)}>
                  <MenuItem value="XGBoost 2.1">XGBoost 2.1</MenuItem>
                  <MenuItem value="LightGBM 4.3">LightGBM 4.3</MenuItem>
                  <MenuItem value="PyTorch 2.4">PyTorch 2.4</MenuItem>
                  <MenuItem value="scikit-learn 1.5">scikit-learn 1.5</MenuItem>
                </Select>
              </FormControl>
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1.5 }}>
              <TextField size="small" type="number" label="learning_rate" value={lr} onChange={(e) => setLr(Number(e.target.value))} slotProps={{ htmlInput: { step: 0.01, min: 0.001, max: 0.5 } }} />
              <TextField size="small" type="number" label="max_depth" value={maxDepth} onChange={(e) => setMaxDepth(Number(e.target.value))} slotProps={{ htmlInput: { min: 2, max: 14 } }} />
              <TextField size="small" type="number" label="n_estimators" value={nEst} onChange={(e) => setNEst(Number(e.target.value))} slotProps={{ htmlInput: { step: 50, min: 50, max: 1200 } }} />
            </Box>
            <FormControlLabel
              control={<Switch size="small" checked={autoReg} onChange={(e) => setAutoReg(e.target.checked)} />}
              label={<Typography variant="body2" sx={{ fontSize: "0.84rem" }}>Tự động đăng ký thành Model phiên bản mới (stage: staging) sau khi train xong</Typography>}
            />
            <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
              <Button variant="outlined" onClick={() => setJobDialogOpen(false)}>Hủy</Button>
              <Button type="submit" variant="contained" disabled={submittingJob} startIcon={<RocketLaunchOutlinedIcon />}>
                {submittingJob ? "Đang huấn luyện..." : "Chạy Training Job"}
              </Button>
            </Stack>
          </Stack>
          </Box>
        </DialogContent>
      </Dialog>
    </Stack>
  );
};
