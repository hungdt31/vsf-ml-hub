import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CodeIcon from "@mui/icons-material/Code";
import { apiFetch } from "../api";
import { JupyterNotebookEditor } from "../components/JupyterNotebookEditor";
import { Notebook, Workspace } from "../types";

export const NotebooksPage: React.FC<{
  ws: Workspace;
  query: string;
  openCreateSignal?: number;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ ws, query, openCreateSignal, onToast }) => {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const load = async () => {
    const list = await apiFetch<Notebook[]>(`/api/workspaces/${ws.id}/notebooks`);
    setNotebooks(list);
    if (list.length > 0 && (!selectedId || !list.some((n) => n.id === selectedId))) {
      setSelectedId(list[0].id);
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

  const filtered = notebooks.filter(
    (n) => !query || n.title.toLowerCase().includes(query) || n.description.toLowerCase().includes(query)
  );

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5">Code · Jupyter Notebooks</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Chỉnh sửa và chạy trực tiếp Python Notebooks của team <strong>{ws.name}</strong>.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating((v) => !v)}>
          New Notebook
        </Button>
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

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "260px 1fr" }, gap: 2.5, alignItems: "start" }}>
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
                  primary={nb.title}
                  secondary={`${nb.cells.length} cells · ${nb.author_name || ""}`}
                  slotProps={{ primary: { variant: "subtitle2", noWrap: true }, secondary: { variant: "caption", noWrap: true } }}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>

        {current ? (
          <JupyterNotebookEditor
            workspaceId={ws.id}
            notebook={current}
            onSaved={load}
            onToast={onToast}
          />
        ) : (
          <Paper variant="outlined" sx={{ p: 6, textAlign: "center", borderRadius: 3 }}>
            <Typography variant="body2" color="text.secondary">
              Chọn một notebook ở bên trái hoặc bấm New Notebook.
            </Typography>
          </Paper>
        )}
      </Box>
    </Stack>
  );
};
