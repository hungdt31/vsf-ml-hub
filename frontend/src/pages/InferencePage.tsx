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
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import BoltIcon from "@mui/icons-material/Bolt";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { apiFetch } from "../api";
import { InferenceEndpoint, Workspace } from "../types";

export const InferencePage: React.FC<{
  ws: Workspace;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ ws, onToast }) => {
  const [endpoints, setEndpoints] = useState<InferenceEndpoint[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [running, setRunning] = useState(false);

  const load = async () => {
    const list = await apiFetch<InferenceEndpoint[]>(`/api/workspaces/${ws.id}/endpoints`);
    setEndpoints(list);
    if (list.length > 0) {
      const ep = list.find((e) => e.id === selectedId) || list[0];
      setSelectedId(ep.id);
      const defs: Record<string, number> = {};
      ep.input_schema.forEach((f) => (defs[f.name] = f.default));
      setInputs(defs);
    } else {
      setSelectedId(null);
    }
  };

  useEffect(() => {
    setResult(null);
    load().catch(() => {});
  }, [ws.id]);

  const current = endpoints.find((e) => e.id === selectedId) || null;
  const pickEp = (ep: InferenceEndpoint) => {
    setSelectedId(ep.id);
    setResult(null);
    const defs: Record<string, number> = {};
    ep.input_schema.forEach((f) => (defs[f.name] = f.default));
    setInputs(defs);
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

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">Inference</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Các mô hình đã train và triển khai — nhập thông số để test output trực tiếp.
        </Typography>
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "280px 1fr" }, gap: 2.5 }}>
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
                  secondary={`${ep.model_name} v${ep.model_version} · ${ep.total_calls} calls`}
                  slotProps={{ secondary: { variant: "caption" } }}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>

        <Card>
          <CardContent>
            {current ? (
              <Stack spacing={2.5}>
                <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <BoltIcon sx={{ color: "#20BEFF" }} />
                    <Box>
                      <Typography variant="subtitle1">{current.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {current.model_name} v{current.model_version} ({current.framework})
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" spacing={0.75}>
                    {Object.entries(current.metrics).map(([k, v]) => (
                      <Chip key={k} size="small" label={`${k}=${v}`} sx={{ fontFamily: "monospace", fontSize: 11 }} />
                    ))}
                  </Stack>
                </Stack>
                <Divider />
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
                    {running ? "Running..." : "Run Inference Test"}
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
