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
  MenuItem,
  Paper,
  Select,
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
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import StorageOutlinedIcon from "@mui/icons-material/StorageOutlined";
import { apiFetch } from "../api";
import { Dataset, Workspace } from "../types";

interface ValidationReport {
  dataset_id: string;
  name: string;
  version: string;
  null_rate_pct: number;
  freshness: string;
  quality_score: number;
  checks: { name: string; status: string; detail: string }[];
  sample_rows: Record<string, unknown>[];
}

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
  const [validation, setValidation] = useState<ValidationReport | null>(null);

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

  const inspectDataset = async (ds: Dataset) => {
    try {
      const rep = await apiFetch<ValidationReport>(`/api/workspaces/${ws.id}/datasets/${ds.id}/validate`, {
        method: "POST",
      });
      setValidation(rep);
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Không thể kiểm tra chất lượng dữ liệu");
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
            Bộ dữ liệu có phiên bản, kiểm tra chất lượng &amp; phân loại PII của team <strong>{ws.name}</strong> ({ws.pnl.toUpperCase()}).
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

      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 2 }}>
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
                <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  <Box sx={{ width: 34, height: 34, borderRadius: 2, bgcolor: "#E8F7FF", color: "#20BEFF", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <StorageOutlinedIcon fontSize="small" />
                  </Box>
                  <Chip size="small" label={d.version || "v1.0"} sx={{ height: 21, fontSize: 10.5, fontFamily: "monospace", fontWeight: 700 }} />
                </Stack>
                <Stack direction="row" spacing={0.5}>
                  <Chip
                    size="small"
                    variant="outlined"
                    label={d.freshness === "stale" ? "Stale" : "Fresh"}
                    color={d.freshness === "stale" ? "warning" : "success"}
                    sx={{ height: 22, fontSize: 10, flexShrink: 0 }}
                  />
                  <Chip
                    size="small"
                    label={d.pii_level}
                    color={d.pii_level === "restricted" ? "error" : d.pii_level === "pseudonymized" ? "warning" : "success"}
                    sx={{ height: 22, fontSize: 10.5, flexShrink: 0 }}
                  />
                </Stack>
              </Stack>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" title={d.name} sx={{ fontFamily: "monospace", wordBreak: "break-word" }}>
                  {d.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                  {d.author_name || "Team"} · {d.source} · Null: {d.null_rate_pct ?? 0.4}%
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
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="caption" color="text.secondary">
                  <strong>{d.row_count.toLocaleString()}</strong> rows · {d.size_mb} MB
                </Typography>
                <Button size="small" variant="outlined" startIcon={<FactCheckOutlinedIcon sx={{ fontSize: 15 }} />} onClick={() => inspectDataset(d)}>
                  Quality &amp; Preview
                </Button>
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>

      {/* Data Quality & Sample Preview Dialog */}
      <Dialog
        open={Boolean(validation)}
        onClose={() => setValidation(null)}
        maxWidth="md"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: "16px" } } }}
      >
        {validation && (
          <>
            <DialogTitle sx={{ borderBottom: "1px solid #E8EAED", pb: 1.5 }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                <Box>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Typography variant="h6" sx={{ fontSize: "1.05rem", fontFamily: "monospace" }}>
                      {validation.name} ({validation.version})
                    </Typography>
                    <Chip size="small" color="success" label={`Quality Score: ${validation.quality_score}/100`} sx={{ fontWeight: 700 }} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    Kiểm định chất lượng dữ liệu &amp; xem trước bản ghi mẫu (Data Engineer &amp; Business Analyst)
                  </Typography>
                </Box>
                <IconButton size="small" onClick={() => setValidation(null)}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>
            </DialogTitle>
            <DialogContent sx={{ pt: 2.5, pb: 3 }}>
              <Stack spacing={2}>
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.25 }}>
                  {validation.checks.map((ck) => (
                    <Alert
                      key={ck.name}
                      severity={ck.status === "PASS" ? "success" : ck.status === "WARN" ? "warning" : "error"}
                      sx={{ py: 0.4, borderRadius: "10px", fontSize: "0.78rem" }}
                    >
                      <strong>{ck.name}:</strong> {ck.detail}
                    </Alert>
                  ))}
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Sample Data Preview (4 dòng mẫu đã che PII)
                  </Typography>
                  {validation.sample_rows.length > 0 ? (
                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: "10px" }}>
                      <Table size="small">
                        <TableHead>
                          <TableRow sx={{ bgcolor: "#F8F9FA" }}>
                            {Object.keys(validation.sample_rows[0]).map((col) => (
                              <TableCell key={col} sx={{ fontFamily: "monospace", fontWeight: 700, fontSize: "0.76rem" }}>
                                {col}
                              </TableCell>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {validation.sample_rows.map((r, i) => (
                            <TableRow key={i} hover>
                              {Object.values(r).map((v, j) => (
                                <TableCell key={j} sx={{ fontFamily: "monospace", fontSize: "0.75rem" }}>
                                  {String(v)}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    <Typography variant="caption" color="text.secondary">Dataset chưa khai báo cột schema.</Typography>
                  )}
                </Box>
              </Stack>
            </DialogContent>
          </>
        )}
      </Dialog>
    </Stack>
  );
};
