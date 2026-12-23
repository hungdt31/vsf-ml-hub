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
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import StorageOutlinedIcon from "@mui/icons-material/StorageOutlined";
import { apiFetch } from "../api";
import { Dataset, Workspace } from "../types";

export const DatasetsPage: React.FC<{
  ws: Workspace;
  query: string;
  openCreateSignal?: number;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ ws, query, openCreateSignal, onToast }) => {
  const [items, setItems] = useState<Dataset[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [source, setSource] = useState("Kaggle / Nội bộ");
  const [desc, setDesc] = useState("");
  const [rows, setRows] = useState(10000);
  const [pii, setPii] = useState<"none" | "pseudonymized" | "restricted">("pseudonymized");

  const load = () =>
    apiFetch<Dataset[]>(`/api/workspaces/${ws.id}/datasets`)
      .then(setItems)
      .catch(() => {});

  useEffect(() => {
    load();
  }, [ws.id]);

  useEffect(() => {
    if (openCreateSignal) setAdding(true);
  }, [openCreateSignal]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/workspaces/${ws.id}/datasets`, {
        method: "POST",
        body: JSON.stringify({
          name,
          description: desc,
          source,
          row_count: rows,
          size_mb: Math.round(rows * 0.0004 * 10) / 10,
          pii_level: pii,
          columns: [
            { name: "id", type: "string" },
            { name: "feature_1", type: "float" },
            { name: "target", type: "float" },
          ],
        }),
      });
      setName("");
      setDesc("");
      setAdding(false);
      onToast("ok", "Đã tạo Dataset mới.");
      load();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi");
    }
  };

  const filtered = items.filter(
    (d) => !query || d.name.toLowerCase().includes(query) || d.description.toLowerCase().includes(query)
  );

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5">Datasets</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Bộ dữ liệu của team <strong>{ws.name}</strong> ({ws.pnl.toUpperCase()}).
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAdding((v) => !v)}>
          New Dataset
        </Button>
      </Stack>

      {adding && (
        <Card sx={{ bgcolor: "#F8F9FA" }}>
          <CardContent component="form" onSubmit={submit}>
            <Typography variant="subtitle2" sx={{ mb: 2 }}>
              Create New Dataset
            </Typography>
            <Stack spacing={2}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr 1fr" }, gap: 2 }}>
                <TextField required size="small" label="Tên dataset" value={name} onChange={(e) => setName(e.target.value)} />
                <TextField size="small" label="Nguồn dữ liệu" value={source} onChange={(e) => setSource(e.target.value)} />
                <FormControl size="small">
                  <InputLabel>Mức PII</InputLabel>
                  <Select value={pii} label="Mức PII" onChange={(e) => setPii(e.target.value as "none" | "pseudonymized" | "restricted")}>
                    <MenuItem value="none">None</MenuItem>
                    <MenuItem value="pseudonymized">Pseudonymized</MenuItem>
                    <MenuItem value="restricted">Restricted</MenuItem>
                  </Select>
                </FormControl>
              </Box>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "2fr 1fr" }, gap: 2 }}>
                <TextField size="small" label="Mô tả" value={desc} onChange={(e) => setDesc(e.target.value)} />
                <TextField size="small" type="number" label="Số dòng" value={rows} onChange={(e) => setRows(Number(e.target.value))} />
              </Box>
              <Stack direction="row" spacing={1}>
                <Button type="submit" variant="contained" size="small">Create</Button>
                <Button variant="outlined" size="small" onClick={() => setAdding(false)}>Cancel</Button>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 2 }}>
        {filtered.map((d) => (
          <Card
            key={d.id}
            sx={{
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              "&:hover": { borderColor: "#BDC1C6", boxShadow: "0 4px 12px rgba(60,64,67,0.08)" },
            }}
          >
            <CardContent sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between", mb: 1.25 }}>
                <Box sx={{ width: 34, height: 34, borderRadius: 2, bgcolor: "#E8F7FF", color: "#20BEFF", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <StorageOutlinedIcon fontSize="small" />
                </Box>
                <Chip
                  size="small"
                  label={d.pii_level}
                  color={d.pii_level === "restricted" ? "error" : d.pii_level === "pseudonymized" ? "warning" : "success"}
                  sx={{ height: 22, fontSize: 10.5, flexShrink: 0 }}
                />
              </Stack>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" title={d.name} sx={{ fontFamily: "monospace", wordBreak: "break-word" }}>
                  {d.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                  {d.author_name || "Team"} · {d.source}
                </Typography>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25, fontSize: 12.5, flex: 1 }}>
                {d.description}
              </Typography>
              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 1.5 }}>
                {d.columns.slice(0, 5).map((c) => (
                  <Chip key={c.name} size="small" label={c.name} sx={{ fontFamily: "monospace", fontSize: 10.5, height: 22 }} />
                ))}
              </Stack>
              <Divider sx={{ my: 1.5 }} />
              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography variant="caption" color="text.secondary">
                  <strong>{d.row_count.toLocaleString()}</strong> rows
                </Typography>
                <Typography variant="caption" color="text.secondary">{d.size_mb} MB</Typography>
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Stack>
  );
};
