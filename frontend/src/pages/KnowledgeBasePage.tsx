import React, { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import PublicOutlinedIcon from "@mui/icons-material/PublicOutlined";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import { apiFetch } from "../api";
import { KnowledgeCategory, KnowledgeDoc, Workspace } from "../types";

const KNOWLEDGE_CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  platform_guide: "Hướng dẫn nền tảng",
  governance: "Quy trình / HITL",
  security: "Bảo mật & Guardrails",
  team_sop: "SOP riêng của Team",
  faq: "FAQ",
};

export const KnowledgeBasePage: React.FC<{
  workspaces: Workspace[];
  query?: string;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ workspaces, query = "", onToast }) => {
  const [kbDocs, setKbDocs] = useState<KnowledgeDoc[]>([]);
  const [kbScopeFilter, setKbScopeFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"list" | "form">("list");
  const [editingDoc, setEditingDoc] = useState<KnowledgeDoc | null>(null);
  const [kbTitle, setKbTitle] = useState("");
  const [kbCategory, setKbCategory] = useState<KnowledgeCategory>("platform_guide");
  const [kbWorkspaceId, setKbWorkspaceId] = useState<string>("global");
  const [kbContent, setKbContent] = useState("");
  const [kbActive, setKbActive] = useState(true);

  const loadKnowledge = () => {
    apiFetch<KnowledgeDoc[]>("/api/knowledge")
      .then(setKbDocs)
      .catch(() => {});
  };

  useEffect(() => {
    loadKnowledge();
  }, []);

  const openNewKb = () => {
    setEditingDoc(null);
    setKbTitle("");
    setKbCategory("platform_guide");
    setKbWorkspaceId("global");
    setKbContent("");
    setKbActive(true);
    setViewMode("form");
  };

  const openEditKb = (doc: KnowledgeDoc) => {
    setEditingDoc(doc);
    setKbTitle(doc.title);
    setKbCategory(doc.category);
    setKbWorkspaceId(doc.workspace_id || "global");
    setKbContent(doc.content);
    setKbActive(doc.is_active);
    setViewMode("form");
  };

  const backToList = () => {
    setViewMode("list");
    setEditingDoc(null);
  };

  const saveKbDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const wsVal = kbWorkspaceId === "global" ? null : kbWorkspaceId;
      if (editingDoc) {
        await apiFetch<KnowledgeDoc>(`/api/knowledge/${editingDoc.id}`, {
          method: "PUT",
          body: JSON.stringify({
            title: kbTitle,
            category: kbCategory,
            workspace_id: wsVal,
            clear_workspace: wsVal === null,
            content: kbContent,
            is_active: kbActive,
          }),
        });
        onToast("ok", "Đã cập nhật bài tri thức cho AI Assistant!");
      } else {
        await apiFetch<KnowledgeDoc>("/api/knowledge", {
          method: "POST",
          body: JSON.stringify({
            title: kbTitle,
            category: kbCategory,
            workspace_id: wsVal,
            content: kbContent,
            is_active: kbActive,
          }),
        });
        onToast("ok", "Đã thêm bài tri thức mới cho AI Assistant!");
      }
      backToList();
      loadKnowledge();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi lưu bài tri thức");
    }
  };

  const toggleKbActive = async (doc: KnowledgeDoc) => {
    try {
      await apiFetch<KnowledgeDoc>(`/api/knowledge/${doc.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: !doc.is_active }),
      });
      loadKnowledge();
      onToast("ok", !doc.is_active ? "Đã bật bài tri thức." : "Đã tắt bài tri thức.");
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi cập nhật");
    }
  };

  const deleteKbDoc = async (doc: KnowledgeDoc) => {
    try {
      await apiFetch(`/api/knowledge/${doc.id}`, { method: "DELETE" });
      if (editingDoc?.id === doc.id) {
        backToList();
      }
      loadKnowledge();
      onToast("ok", `Đã xóa bài tri thức "${doc.title}".`);
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi xóa");
    }
  };

  const filteredKb = kbDocs.filter((d) => {
    const scopeOk =
      kbScopeFilter === "all"
        ? true
        : kbScopeFilter === "global"
          ? d.workspace_id === null
          : d.workspace_id === kbScopeFilter;
    const q = query.trim().toLowerCase();
    const qOk = !q || d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q);
    return scopeOk && qOk;
  });

  if (viewMode === "form") {
    return (
      <Stack spacing={2.5}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1.5 }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<ArrowBackIcon />}
            onClick={backToList}
            sx={{ borderRadius: "10px", textTransform: "none", fontWeight: 600 }}
          >
            Quay lại danh sách
          </Button>
          {editingDoc && (
            <Button
              variant="outlined"
              color="error"
              size="small"
              startIcon={<DeleteOutlinedIcon />}
              onClick={() => deleteKbDoc(editingDoc)}
              sx={{ borderRadius: "10px", textTransform: "none", fontWeight: 600 }}
            >
              Xóa bài tri thức
            </Button>
          )}
        </Stack>

        <Card sx={{ bgcolor: "#F8F9FA", borderColor: "#20BEFF", borderRadius: "14px" }}>
          <CardContent component="form" onSubmit={saveKbDoc} sx={{ p: { xs: 2.5, sm: 3 } }}>
            <Stack spacing={2.25}>
              <Box>
                <Typography variant="h6" sx={{ fontSize: "1.05rem", fontWeight: 700 }}>
                  {editingDoc ? "Chỉnh sửa bài tri thức AI" : "Tạo bài tri thức mới cho AI Assistant"}
                </Typography>
                {editingDoc ? (
                  <Typography variant="caption" color="text.secondary">
                    Cập nhật lần cuối bởi <strong>{editingDoc.updated_by_name || editingDoc.updated_by}</strong> ·{" "}
                    {editingDoc.updated_at.replace("T", " ").slice(0, 19)} UTC
                  </Typography>
                ) : (
                  <Typography variant="caption" color="text.secondary">
                    Nội dung sau khi kích hoạt sẽ tự động được nạp vào Context Rail của AI Assistant.
                  </Typography>
                )}
              </Box>

              {editingDoc && editingDoc.security_warnings.length > 0 && (
                <Alert
                  severity="warning"
                  icon={<WarningAmberOutlinedIcon fontSize="small" />}
                  sx={{ py: 0.5, borderRadius: "10px", fontSize: 12.5 }}
                >
                  <strong>Cảnh báo Guardrail ({editingDoc.security_warnings.length}):</strong>{" "}
                  {editingDoc.security_warnings.map((w) => w.detail).join(" · ")} —{" "}
                  <em>Context Spotlighting sẽ tự vô hiệu hóa lệnh ẩn khi AI đọc.</em>
                </Alert>
              )}

              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "2fr 1fr 1fr" }, gap: 1.75 }}>
                <TextField
                  required
                  size="small"
                  label="Tiêu đề bài tri thức"
                  placeholder="VD: Hướng dẫn sử dụng trang Code & Jupyter Notebook"
                  value={kbTitle}
                  onChange={(e) => setKbTitle(e.target.value)}
                  sx={{ bgcolor: "#FFFFFF", borderRadius: "10px" }}
                />
                <FormControl size="small" sx={{ bgcolor: "#FFFFFF", borderRadius: "10px" }}>
                  <InputLabel>Danh mục</InputLabel>
                  <Select value={kbCategory} label="Danh mục" onChange={(e) => setKbCategory(e.target.value as KnowledgeCategory)}>
                    {Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, v]) => (
                      <MenuItem key={k} value={k}>
                        {v}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl size="small" sx={{ bgcolor: "#FFFFFF", borderRadius: "10px" }}>
                  <InputLabel>Phạm vi áp dụng</InputLabel>
                  <Select value={kbWorkspaceId} label="Phạm vi áp dụng" onChange={(e) => setKbWorkspaceId(e.target.value)}>
                    <MenuItem value="global">Toàn hệ thống (Global)</MenuItem>
                    {workspaces.map((w) => (
                      <MenuItem key={w.id} value={w.id}>
                        {w.name} ({w.pnl.toUpperCase()})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>

              <TextField
                required
                multiline
                minRows={10}
                maxRows={22}
                size="small"
                label="Nội dung tri thức (AI sẽ đọc để trả lời người dùng)"
                placeholder="Nhập hướng dẫn, quy định, tiêu chuẩn SLA hoặc FAQ..."
                value={kbContent}
                onChange={(e) => setKbContent(e.target.value)}
                sx={{ bgcolor: "#FFFFFF", borderRadius: "10px" }}
              />

              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1.5, pt: 0.5 }}>
                <FormControlLabel
                  control={<Switch size="small" checked={kbActive} onChange={(e) => setKbActive(e.target.checked)} />}
                  label={<Typography variant="body2" sx={{ fontSize: "0.84rem" }}>Kích hoạt cho AI Assistant sử dụng ngay</Typography>}
                />
                <Stack direction="row" spacing={1}>
                  <Button type="submit" variant="contained" startIcon={<SaveOutlinedIcon />} sx={{ borderRadius: "10px" }}>
                    {editingDoc ? "Lưu thay đổi" : "Lưu bài tri thức"}
                  </Button>
                  <Button variant="outlined" onClick={backToList} sx={{ borderRadius: "10px" }}>
                    Hủy
                  </Button>
                </Stack>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <MenuBookOutlinedIcon sx={{ color: "#20BEFF" }} />
            <Typography variant="h5">Knowledge Base</Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Quản lý kho tri thức cho AI Assistant — bấm vào từng bài viết để xem chi tiết và chỉnh sửa.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openNewKb}>
          Thêm bài tri thức
        </Button>
      </Stack>

      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1.5 }}>
        <FormControl size="small" sx={{ minWidth: 240 }}>
          <InputLabel>Lọc theo phạm vi</InputLabel>
          <Select value={kbScopeFilter} label="Lọc theo phạm vi" onChange={(e) => setKbScopeFilter(e.target.value)}>
            <MenuItem value="all">Tất cả phạm vi ({kbDocs.length})</MenuItem>
            <MenuItem value="global">Toàn hệ thống (Global)</MenuItem>
            {workspaces.map((w) => (
              <MenuItem key={w.id} value={w.id}>
                {w.name} ({w.pnl.toUpperCase()})
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Typography variant="caption" color="text.secondary">
          Đang hiển thị {filteredKb.length} / {kbDocs.length} bài tri thức
        </Typography>
      </Stack>

      <Stack spacing={1.5}>
        {filteredKb.map((doc) => (
          <Card
            key={doc.id}
            onClick={() => openEditKb(doc)}
            sx={{
              opacity: doc.is_active ? 1 : 0.68,
              borderRadius: "14px",
              cursor: "pointer",
              transition: "border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease",
              "&:hover": {
                borderColor: "#20BEFF",
                boxShadow: "0 4px 14px rgba(32, 190, 255, 0.12)",
                transform: "translateY(-1px)",
              },
            }}
          >
            <CardContent sx={{ py: 2, "&:last-child": { pb: 2 } }}>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.75 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, wordBreak: "break-word" }}>
                      {doc.title}
                    </Typography>
                    {doc.workspace_id ? (
                      <Chip
                        size="small"
                        color="secondary"
                        label={`${doc.workspace_pnl?.toUpperCase() || "WS"} · ${doc.workspace_name || doc.workspace_id}`}
                        sx={{ height: 22, fontSize: 10.5 }}
                      />
                    ) : (
                      <Chip
                        size="small"
                        icon={<PublicOutlinedIcon sx={{ fontSize: 14 }} />}
                        label="Global"
                        sx={{ height: 22, fontSize: 10.5, bgcolor: "#E8F7FF", color: "#006994" }}
                      />
                    )}
                    <Chip
                      size="small"
                      variant="outlined"
                      label={KNOWLEDGE_CATEGORY_LABELS[doc.category] || doc.category}
                      sx={{ height: 22, fontSize: 10.5 }}
                    />
                    {!doc.is_active && <Chip size="small" label="Đang tắt" sx={{ height: 22, fontSize: 10.5 }} />}
                    {doc.security_warnings.length > 0 && (
                      <Chip
                        size="small"
                        color="warning"
                        icon={<WarningAmberOutlinedIcon sx={{ fontSize: 14 }} />}
                        label={`Cảnh báo (${doc.security_warnings.length})`}
                        sx={{ height: 22, fontSize: 10.5 }}
                      />
                    )}
                  </Stack>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{
                      mt: 0.75,
                      fontSize: 13,
                      lineHeight: 1.5,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                    }}
                  >
                    {doc.content}
                  </Typography>

                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                    Cập nhật bởi <strong>{doc.updated_by_name || doc.updated_by}</strong> · {doc.updated_at.replace("T", " ").slice(0, 19)} UTC
                  </Typography>
                </Box>

                <Stack
                  direction="row"
                  spacing={0.25}
                  sx={{ alignItems: "center", flexShrink: 0 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Tooltip title={doc.is_active ? "Tắt bài tri thức" : "Bật bài tri thức"}>
                    <Switch
                      size="small"
                      checked={doc.is_active}
                      onChange={() => toggleKbActive(doc)}
                    />
                  </Tooltip>
                  <Tooltip title="Xem chi tiết & chỉnh sửa">
                    <IconButton size="small" onClick={() => openEditKb(doc)}>
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Xóa bài tri thức">
                    <IconButton size="small" color="error" onClick={() => deleteKbDoc(doc)}>
                      <DeleteOutlinedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <ChevronRightIcon fontSize="small" sx={{ color: "text.disabled", ml: 0.25 }} />
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        ))}

        {filteredKb.length === 0 && (
          <Paper variant="outlined" sx={{ p: 4, textAlign: "center", borderRadius: "14px" }}>
            <Typography variant="body2" color="text.secondary">
              Chưa có bài tri thức nào trong phạm vi này. Bấm <strong>Thêm bài tri thức</strong> để tạo mới.
            </Typography>
          </Paper>
        )}
      </Stack>
    </Stack>
  );
};
