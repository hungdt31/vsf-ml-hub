import React, { useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import { apiFetch } from "../../api";
import { PnlItem } from "../../types";

interface Props {
  pnls: PnlItem[];
  onChanged: () => void;
  onToast: (t: "ok" | "err", m: string) => void;
}

export const PnlRegistryCard: React.FC<Props> = ({ pnls, onChanged, onToast }) => {
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [markersText, setMarkersText] = useState("");

  const openNew = () => {
    setEditId(null);
    setCode("");
    setName("");
    setDesc("");
    setMarkersText("");
    setFormOpen(true);
  };

  const openEdit = (p: PnlItem) => {
    setEditId(p.id);
    setCode(p.code);
    setName(p.name);
    setDesc(p.description);
    setMarkersText((p.private_markers || []).join(", "));
    setFormOpen(true);
  };

  const savePnl = async (e: React.FormEvent) => {
    e.preventDefault();
    const private_markers = markersText
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (editId) {
        await apiFetch<PnlItem>(`/api/pnls/${editId}`, {
          method: "PUT",
          body: JSON.stringify({ code, name, description: desc, private_markers }),
        });
        onToast("ok", "Đã cập nhật thông tin đơn vị PnL!");
      } else {
        await apiFetch<PnlItem>("/api/pnls", {
          method: "POST",
          body: JSON.stringify({ code, name, description: desc, private_markers }),
        });
        onToast("ok", "Đã thêm đơn vị PnL mới (Cross-PnL Guardrail tự động kích hoạt)!");
      }
      setFormOpen(false);
      setEditId(null);
      onChanged();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi lưu đơn vị PnL");
    }
  };

  const deletePnl = async (p: PnlItem) => {
    try {
      await apiFetch(`/api/pnls/${p.id}`, { method: "DELETE" });
      onToast("ok", `Đã xóa PnL "${p.name}".`);
      onChanged();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Không thể xóa PnL");
    }
  };

  return (
    <Card>
      <CardContent>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1.5, mb: 2 }}>
          <Box>
            <Typography variant="subtitle1">Quản lý đơn vị PnL (Dynamic PnL Registry)</Typography>
            <Typography variant="caption" color="text.secondary">
              Thêm hoặc chỉnh sửa đơn vị PnL bất kỳ — lớp Cross-PnL Guardrail (Input &amp; Output Rail) tự động cô lập dữ liệu theo danh sách này.
            </Typography>
          </Box>
          <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={openNew}>
            Thêm PnL mới
          </Button>
        </Stack>

        {formOpen && (
          <Paper variant="outlined" component="form" onSubmit={savePnl} sx={{ p: 2, mb: 2, borderRadius: 2.5, bgcolor: "#F8F9FA", borderColor: "#20BEFF" }}>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              {editId ? "Chỉnh sửa thông tin PnL" : "Tạo đơn vị PnL mới"}
            </Typography>
            <Stack spacing={1.5}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1.5fr 2fr" }, gap: 1.5 }}>
                <TextField required size="small" label="Mã PnL (slug)" placeholder="VD: vinhomes, vinmec" value={code} onChange={(e) => setCode(e.target.value)} />
                <TextField required size="small" label="Tên hiển thị" placeholder="VD: Vinhomes" value={name} onChange={(e) => setName(e.target.value)} />
                <TextField size="small" label="Mô tả ngắn" placeholder="Lĩnh vực nghiệp vụ của đơn vị..." value={desc} onChange={(e) => setDesc(e.target.value)} />
              </Box>
              <TextField
                size="small"
                fullWidth
                label="Từ khóa / Marker chống rò rỉ Output Rail (cách nhau dấu phẩy, tùy chọn)"
                placeholder="VD: vh-price-model, vh_customer_leads"
                value={markersText}
                onChange={(e) => setMarkersText(e.target.value)}
              />
              <Stack direction="row" spacing={1}>
                <Button type="submit" variant="contained" size="small" startIcon={<SaveOutlinedIcon />}>
                  {editId ? "Lưu thay đổi" : "Tạo PnL"}
                </Button>
                <Button variant="outlined" size="small" onClick={() => setFormOpen(false)}>
                  Hủy
                </Button>
              </Stack>
            </Stack>
          </Paper>
        )}

        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 1.5 }}>
          {pnls.map((p) => (
            <Paper key={p.id} variant="outlined" sx={{ p: 1.75, borderRadius: 2.5 }}>
              <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Chip size="small" label={p.code.toUpperCase()} color="secondary" sx={{ height: 21, fontSize: 10.5 }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{p.name}</Typography>
                  </Stack>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                    {p.description || "Chưa có mô tả."}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0 }}>
                  <IconButton size="small" onClick={() => openEdit(p)} title="Chỉnh sửa PnL">
                    <EditOutlinedIcon sx={{ fontSize: 17 }} />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    disabled={(p.workspace_count || 0) > 0}
                    onClick={() => deletePnl(p)}
                    title={(p.workspace_count || 0) > 0 ? "Không thể xóa khi còn workspace thuộc PnL này" : "Xóa PnL"}
                  >
                    <DeleteOutlinedIcon sx={{ fontSize: 17 }} />
                  </IconButton>
                </Stack>
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1, fontSize: 11 }}>
                Workspaces: <strong>{p.workspace_count || 0}</strong> · Markers bảo vệ: <strong>{(p.private_markers || []).length}</strong>
              </Typography>
            </Paper>
          ))}
        </Box>
      </CardContent>
    </Card>
  );
};
