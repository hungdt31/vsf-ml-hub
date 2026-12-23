import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Slider,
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
import BoltIcon from "@mui/icons-material/Bolt";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import UndoIcon from "@mui/icons-material/Undo";
import { apiFetch } from "../api";
import { InferenceEndpoint, Workspace } from "../types";

interface BatchResult {
  endpoint: string;
  model: string;
  row_count: number;
  latency_ms: number;
  summary: { avg: number; min: number; max: number };
  results: { row_index: number; inputs: Record<string, number>; output: Record<string, unknown> }[];
}

function buildDefaultBatchJson(ep: InferenceEndpoint): string {
  const rows = [0, 1, 2].map((offset) => {
    const r: Record<string, number> = {};
    ep.input_schema.forEach((f) => {
      const span = f.max - f.min;
      const val = Math.min(f.max, Math.max(f.min, f.default + (offset - 1) * Math.max(f.step, span * 0.15)));
      r[f.name] = Number(val.toFixed(2));
    });
    return r;
  });
  return JSON.stringify(rows, null, 2);
}

export const InferencePage: React.FC<{
  ws: Workspace;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ ws, onToast }) => {
  const [endpoints, setEndpoints] = useState<InferenceEndpoint[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [inputs, setInputs] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [batchText, setBatchText] = useState("");
  const [batchResult, setBatchResult] = useState<BatchResult | null>(null);
  const [canaryDraft, setCanaryDraft] = useState<number>(100);
  const [running, setRunning] = useState(false);

  const canOperate = ws.my_role === "lead" || ws.my_role === "admin";

  const load = async () => {
    const list = await apiFetch<InferenceEndpoint[]>(`/api/workspaces/${ws.id}/endpoints`);
    setEndpoints(list);
    if (list.length > 0) {
      const ep = list.find((e) => e.id === selectedId) || list[0];
      setSelectedId(ep.id);
      const defs: Record<string, number> = {};
      ep.input_schema.forEach((f) => (defs[f.name] = f.default));
      setInputs(defs);
      setBatchText(buildDefaultBatchJson(ep));
      setCanaryDraft(ep.canary_pct ?? 100);
    } else {
      setSelectedId(null);
    }
  };

  useEffect(() => {
    setResult(null);
    setBatchResult(null);
    load().catch(() => {});
  }, [ws.id]);

  const current = endpoints.find((e) => e.id === selectedId) || null;
  const pickEp = (ep: InferenceEndpoint) => {
    setSelectedId(ep.id);
    setResult(null);
    setBatchResult(null);
    const defs: Record<string, number> = {};
    ep.input_schema.forEach((f) => (defs[f.name] = f.default));
    setInputs(defs);
    setBatchText(buildDefaultBatchJson(ep));
    setCanaryDraft(ep.canary_pct ?? 100);
  };

  const runPredict = async () => {
    if (!current) return;
    setRunning(true);
    try {
      const res = await apiFetch<Record<string, unknown>>(
        `/api/workspaces/${ws.id}/endpoints/${current.id}/predict`,
        { method: "POST", body: JSON.stringify({ inputs }) }
      );
      setResult(res);
      load();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi suy luận");
    } finally {
      setRunning(false);
    }
  };

  const runBatch = async () => {
    if (!current) return;
    let parsed: Record<string, number>[];
    try {
      const raw = JSON.parse(batchText);
      if (!Array.isArray(raw) || raw.length === 0) throw new Error("Cần mảng JSON gồm ít nhất 1 dòng.");
      parsed = raw;
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "JSON Batch không hợp lệ");
      return;
    }
    setRunning(true);
    try {
      const res = await apiFetch<BatchResult>(
        `/api/workspaces/${ws.id}/endpoints/${current.id}/batch-predict`,
        { method: "POST", body: JSON.stringify({ rows: parsed }) }
      );
      setBatchResult(res);
      load();
      onToast("ok", `Batch Scoring hoàn tất ${res.row_count} dòng (${res.latency_ms} ms).`);
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi Batch Inference");
    } finally {
      setRunning(false);
    }
  };

  const saveTrafficSplit = async () => {
    if (!current) return;
    try {
      await apiFetch(`/api/workspaces/${ws.id}/endpoints/${current.id}/traffic`, {
        method: "POST",
        body: JSON.stringify({ canary_pct: canaryDraft }),
      });
      load();
      onToast("ok", `Đã cập nhật Traffic Split cho ${current.name}: ${canaryDraft}% lưu lượng.`);
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Không thể cập nhật traffic");
    }
  };

  const doRollback = async () => {
    if (!current) return;
    try {
      await apiFetch(`/api/workspaces/${ws.id}/endpoints/${current.id}/rollback`, { method: "POST" });
      load();
      onToast("ok", `Đã Rollback ${current.name} về phiên bản Production trước đó!`);
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Không thể Rollback");
    }
  };

  const curlSnippet = current
    ? `curl -X POST "http://localhost:8000/api/workspaces/${ws.id}/endpoints/${current.id}/predict" \\\n  -H "Authorization: Bearer <YOUR_TOKEN>" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify({ inputs })}'`
    : "";

  const pySnippet = current
    ? `import requests\n\nresp = requests.post(\n    "http://localhost:8000/api/workspaces/${ws.id}/endpoints/${current.id}/predict",\n    headers={"Authorization": "Bearer <YOUR_TOKEN>"},\n    json={"inputs": ${JSON.stringify(inputs)}},\n)\nprint(resp.json())`
    : "";

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">Inference · Online &amp; Batch Endpoints</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Kiểm thử Online REST thời gian thực, chấm điểm Batch hàng loạt, điều chỉnh <strong>Traffic Split (%)</strong> &amp; sao chép API tích hợp.
        </Typography>
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "285px 1fr" }, gap: 2.5 }}>
        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: "hidden" }}>
          <List disablePadding>
            {endpoints.map((ep) => (
              <ListItemButton
                key={ep.id}
                selected={ep.id === selectedId}
                onClick={() => pickEp(ep)}
                sx={{ borderBottom: 1, borderColor: "divider", "&.Mui-selected": { bgcolor: "#E8F7FF" } }}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between", minWidth: 0 }}>
                      <Typography variant="subtitle2" noWrap title={ep.name} sx={{ fontFamily: "monospace", minWidth: 0, flex: 1 }}>
                        {ep.name}
                      </Typography>
                      <Chip size="small" label={ep.status} color={ep.status === "active" ? "success" : "default"} sx={{ height: 20, fontSize: 10, flexShrink: 0 }} />
                    </Stack>
                  }
                  secondary={`${ep.model_name} v${ep.model_version} · Traffic ${ep.canary_pct ?? 100}% · ${ep.total_calls} calls`}
                  slotProps={{ secondary: { variant: "caption" } }}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>

        <Card>
          <CardContent>
            {current ? (
              <Stack spacing={2.25}>
                <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <BoltIcon sx={{ color: "#20BEFF" }} />
                    <Box>
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                        <Typography variant="subtitle1">{current.name}</Typography>
                        <Chip size="small" label={`Traffic: ${current.canary_pct ?? 100}%`} sx={{ height: 21, fontSize: 10.5, fontFamily: "monospace", bgcolor: "#E8F7FF", color: "#006994" }} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {current.model_name} v{current.model_version} ({current.framework})
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap" }}>
                    {Object.entries(current.metrics).map(([k, v]) => (
                      <Chip key={k} size="small" label={`${k}=${v}`} sx={{ fontFamily: "monospace", fontSize: 11 }} />
                    ))}
                  </Stack>
                </Stack>

                <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: "divider" }}>
                  <Tab label="Online Real-time" />
                  <Tab label="Batch Scoring" />
                  <Tab label="API Integration" />
                </Tabs>

                {tab === 0 && (
                  <Stack spacing={2.25}>
                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                      {current.input_schema.map((f) => (
                        <TextField
                          key={f.name}
                          size="small"
                          type="number"
                          label={`${f.label} [${f.min}–${f.max}]`}
                          value={inputs[f.name] ?? f.default}
                          onChange={(e) => setInputs((p) => ({ ...p, [f.name]: Number(e.target.value) }))}
                          slotProps={{ htmlInput: { step: f.step, min: f.min, max: f.max } }}
                        />
                      ))}
                    </Box>
                    <Box>
                      <Button variant="contained" startIcon={<PlayArrowIcon />} disabled={running || current.status !== "active"} onClick={runPredict}>
                        {running ? "Running..." : "Run Online Inference"}
                      </Button>
                    </Box>
                    {result && (
                      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: "#20BEFF", bgcolor: "#F8F9FA" }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, display: "block", mb: 1 }}>
                          Output ({String(result.latency_ms)} ms)
                        </Typography>
                        <Box component="pre" sx={{ m: 0, p: 1.5, borderRadius: 2, bgcolor: "#202124", color: "#20BEFF", fontSize: 12, overflowX: "auto" }}>
                          {JSON.stringify(result.output, null, 2)}
                        </Box>
                      </Paper>
                    )}

                    {/* Traffic Split (Canary/Blue-Green) & Rollback */}
                    {canOperate && (
                      <>
                        <Divider />
                        <Paper variant="outlined" sx={{ p: 1.75, borderRadius: "12px", bgcolor: "#FAFBFC" }}>
                          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
                            <Box sx={{ flex: 1, minWidth: 200 }}>
                              <Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>
                                Traffic Split (Canary / Blue-Green): {canaryDraft}% phiên bản v{current.model_version}
                              </Typography>
                              <Slider
                                size="small"
                                min={10}
                                max={100}
                                step={10}
                                value={canaryDraft}
                                onChange={(_, v) => setCanaryDraft(Number(v))}
                              />
                            </Box>
                            <Stack direction="row" spacing={1}>
                              <Button size="small" variant="outlined" onClick={saveTrafficSplit}>
                                Áp dụng {canaryDraft}%
                              </Button>
                              {current.previous_model_id && (
                                <Button size="small" variant="outlined" color="warning" startIcon={<UndoIcon />} onClick={doRollback}>
                                  Rollback
                                </Button>
                              )}
                            </Stack>
                          </Stack>
                        </Paper>
                      </>
                    )}
                  </Stack>
                )}

                {tab === 1 && (
                  <Stack spacing={2}>
                    <Typography variant="caption" color="text.secondary">
                      Nhập danh sách bản ghi JSON để chấm điểm hàng loạt qua <strong>Batch Endpoint</strong>:
                    </Typography>
                    <TextField
                      multiline
                      minRows={6}
                      maxRows={12}
                      value={batchText}
                      onChange={(e) => setBatchText(e.target.value)}
                      slotProps={{ htmlInput: { style: { fontFamily: "monospace", fontSize: 12 } } }}
                    />
                    <Box>
                      <Button variant="contained" startIcon={<PlayArrowIcon />} disabled={running || current.status !== "active"} onClick={runBatch}>
                        {running ? "Scoring..." : "Run Batch Scoring"}
                      </Button>
                    </Box>
                    {batchResult && (
                      <Stack spacing={1.5}>
                        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
                          <Chip size="small" color="success" label={`Scored: ${batchResult.row_count} rows (${batchResult.latency_ms} ms)`} />
                          <Chip size="small" variant="outlined" label={`Avg: ${batchResult.summary.avg}`} />
                          <Chip size="small" variant="outlined" label={`Min: ${batchResult.summary.min} · Max: ${batchResult.summary.max}`} />
                        </Stack>
                        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: "10px" }}>
                          <Table size="small">
                            <TableHead>
                              <TableRow sx={{ bgcolor: "#F8F9FA" }}>
                                <TableCell sx={{ fontWeight: 700, width: 64 }}>#Row</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Inputs</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Prediction Output</TableCell>
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {batchResult.results.map((r) => (
                                <TableRow key={r.row_index} hover>
                                  <TableCell sx={{ fontFamily: "monospace", fontWeight: 700 }}>#{r.row_index}</TableCell>
                                  <TableCell sx={{ fontFamily: "monospace", fontSize: 11.5 }}>{JSON.stringify(r.inputs)}</TableCell>
                                  <TableCell sx={{ fontFamily: "monospace", fontSize: 11.5, fontWeight: 700, color: "#006994" }}>
                                    {JSON.stringify(r.output)}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </TableContainer>
                      </Stack>
                    )}
                  </Stack>
                )}

                {tab === 2 && (
                  <Stack spacing={2}>
                    {[
                      { title: "cURL (REST Online Endpoint)", code: curlSnippet },
                      { title: "Python SDK / Requests", code: pySnippet },
                    ].map((s) => (
                      <Paper key={s.title} variant="outlined" sx={{ p: 1.75, borderRadius: "12px", bgcolor: "#F8F9FA" }}>
                        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                          <Typography variant="caption" sx={{ fontWeight: 700 }}>{s.title}</Typography>
                          <Button
                            size="small"
                            startIcon={<ContentCopyIcon sx={{ fontSize: 14 }} />}
                            onClick={() => {
                              navigator.clipboard?.writeText(s.code).catch(() => {});
                              onToast("ok", `Đã sao chép ${s.title}`);
                            }}
                            sx={{ textTransform: "none", fontSize: 11.5 }}
                          >
                            Copy
                          </Button>
                        </Stack>
                        <Box component="pre" sx={{ m: 0, p: 1.5, borderRadius: "8px", bgcolor: "#202124", color: "#E8EAED", fontSize: 11.5, overflowX: "auto" }}>
                          {s.code}
                        </Box>
                      </Paper>
                    ))}
                  </Stack>
                )}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 6 }}>
                Chọn endpoint bên trái để test output.
              </Typography>
            )}
          </CardContent>
        </Card>
      </Box>
    </Stack>
  );
};
