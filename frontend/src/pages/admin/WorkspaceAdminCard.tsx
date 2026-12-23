import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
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
  Typography,
} from "@mui/material";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import { apiFetch } from "../../api";
import { GuardrailPolicy, PnL, PnlItem, User, Workspace } from "../../types";

interface Props {
  workspace: Workspace;
  pnls: PnlItem[];
  nonAdminUsers: User[];
  onChanged: () => void;
  onToast: (t: "ok" | "err", m: string) => void;
}

export const WorkspaceAdminCard: React.FC<Props> = ({
  workspace: w,
  pnls,
  nonAdminUsers,
  onChanged,
  onToast,
}) => {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(w.name);
  const [editPnl, setEditPnl] = useState<PnL>(w.pnl);
  const [editDesc, setEditDesc] = useState(w.description);

  const [assignUser, setAssignUser] = useState<string>("");
  const [assignRole, setAssignRole] = useState<"lead" | "member">("member");
  const [policy, setPolicy] = useState<GuardrailPolicy | null>(null);

  useEffect(() => {
    apiFetch<GuardrailPolicy>(`/api/workspaces/${w.id}/guardrail-policy`)
      .then(setPolicy)
      .catch(() => {});
  }, [w.id]);

  const startEdit = () => {
    setEditName(w.name);
    setEditPnl(w.pnl);
    setEditDesc(w.description);
    setEditing(true);
  };

  const saveEdit = async () => {
    try {
      await apiFetch(`/api/workspaces/${w.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: editName, pnl: editPnl, description: editDesc }),
      });
      setEditing(false);
      onToast("ok", "Đã cập nhật thông tin Workspace!");
      onChanged();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi cập nhật workspace");
    }
  };

  const assign = async () => {
    const uid = assignUser || nonAdminUsers[0]?.id;
    if (!uid) return;
    try {
      await apiFetch(`/api/workspaces/${w.id}/members`, {
        method: "POST",
        body: JSON.stringify({ user_id: uid, role: assignRole }),
      });
      onToast("ok", `Đã gán thành viên (${assignRole === "lead" ? "Trưởng nhóm" : "Thành viên"}).`);
      onChanged();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi");
    }
  };

  const remove = async (uid: string) => {
    await apiFetch(`/api/workspaces/${w.id}/members/${uid}`, { method: "DELETE" });
    onToast("ok", "Đã gỡ thành viên khỏi không gian.");
    onChanged();
  };

  const savePolicy = async () => {
    if (!policy) return;
    try {
      const updated = await apiFetch<GuardrailPolicy>(`/api/workspaces/${w.id}/guardrail-policy`, {
        method: "PUT",
        body: JSON.stringify({
          enable_openai_moderation: policy.enable_openai_moderation,
          enable_context_spotlighting: policy.enable_context_spotlighting,
          block_competitors: policy.block_competitors,
          block_off_topic: policy.block_off_topic,
          daily_budget_usd: policy.daily_budget_usd,
          rate_limit_per_min: policy.rate_limit_per_min,
        }),
      });
      setPolicy(updated);
      onToast("ok", "Đã lưu cấu hình Guardrails cho workspace!");
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi lưu policy");
    }
  };

  return (
    <Card>
      <CardContent>
        {editing ? (
          <Paper variant="outlined" sx={{ p: 1.75, mb: 2, borderRadius: 2.5, bgcolor: "#F8F9FA", borderColor: "#20BEFF" }}>
            <Typography variant="caption" sx={{ fontWeight: 700, display: "block", mb: 1.25 }}>
              Chỉnh sửa thông tin Workspace
            </Typography>
            <Stack spacing={1.25}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1.5fr 1fr 2fr" }, gap: 1.25 }}>
                <TextField size="small" label="Tên team" value={editName} onChange={(e) => setEditName(e.target.value)} />
                <FormControl size="small">
                  <InputLabel>PnL</InputLabel>
                  <Select value={editPnl} label="PnL" onChange={(e) => setEditPnl(e.target.value)}>
                    {pnls.map((p) => (
                      <MenuItem key={p.id} value={p.code}>
                        {p.name} ({p.code.toUpperCase()})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField size="small" label="Mô tả bài toán ML" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
              </Box>
              <Stack direction="row" spacing={1}>
                <Button size="small" variant="contained" startIcon={<SaveOutlinedIcon />} onClick={saveEdit}>
                  Lưu
                </Button>
                <Button size="small" variant="outlined" onClick={() => setEditing(false)}>
                  Hủy
                </Button>
              </Stack>
            </Stack>
          </Paper>
        ) : (
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
            <Box>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                <Typography variant="subtitle1">{w.name}</Typography>
                <Chip size="small" label={w.pnl.toUpperCase()} color="secondary" sx={{ height: 22, fontSize: 10.5 }} />
                <IconButton size="small" onClick={startEdit} title="Chỉnh sửa thông tin Workspace">
                  <EditOutlinedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Stack>
              <Typography variant="caption" color="text.secondary">{w.description}</Typography>
            </Box>

            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <Select value={assignUser || nonAdminUsers[0]?.id || ""} onChange={(e) => setAssignUser(e.target.value)}>
                  {nonAdminUsers.map((u) => (
                    <MenuItem key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 120 }}>
                <Select value={assignRole} onChange={(e) => setAssignRole(e.target.value as "lead" | "member")}>
                  <MenuItem value="member">Member</MenuItem>
                  <MenuItem value="lead">Team Lead</MenuItem>
                </Select>
              </FormControl>
              <Button variant="contained" size="small" onClick={assign}>
                Assign
              </Button>
            </Stack>
          </Stack>
        )}

        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 2 }}>
          {w.members.map((m) => (
            <Chip
              key={m.id}
              variant="outlined"
              label={`${m.name} · ${m.role === "lead" ? "Lead" : "Member"}`}
              onDelete={() => remove(m.id)}
            />
          ))}
          {w.members.length === 0 && (
            <Typography variant="caption" color="text.secondary">
              Chưa có thành viên nào được gán.
            </Typography>
          )}
        </Stack>

        {policy && (
          <>
            <Divider sx={{ my: 2 }} />
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, display: "block", mb: 1 }}>
              Cấu hình AI Guardrails (Policy-as-Data)
            </Typography>
            <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center", gap: 1.5 }}>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={policy.enable_context_spotlighting}
                    onChange={(e) => setPolicy({ ...policy, enable_context_spotlighting: e.target.checked })}
                  />
                }
                label={<Typography variant="caption">Context Spotlighting</Typography>}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={policy.enable_openai_moderation}
                    onChange={(e) => setPolicy({ ...policy, enable_openai_moderation: e.target.checked })}
                  />
                }
                label={<Typography variant="caption">OpenAI Moderation</Typography>}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={policy.block_competitors}
                    onChange={(e) => setPolicy({ ...policy, block_competitors: e.target.checked })}
                  />
                }
                label={<Typography variant="caption">Chặn đối thủ</Typography>}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={policy.block_off_topic}
                    onChange={(e) => setPolicy({ ...policy, block_off_topic: e.target.checked })}
                  />
                }
                label={<Typography variant="caption">Chặn ngoài phạm vi</Typography>}
              />
              <TextField
                size="small"
                type="number"
                label="Daily Budget ($)"
                value={policy.daily_budget_usd}
                onChange={(e) => setPolicy({ ...policy, daily_budget_usd: Number(e.target.value) })}
                slotProps={{ htmlInput: { step: 0.5, min: 0 } }}
                sx={{ width: 120 }}
              />
              <TextField
                size="small"
                type="number"
                label="Rate / min"
                value={policy.rate_limit_per_min}
                onChange={(e) => setPolicy({ ...policy, rate_limit_per_min: Number(e.target.value) })}
                slotProps={{ htmlInput: { min: 5, max: 600 } }}
                sx={{ width: 100 }}
              />
              <Button variant="outlined" size="small" onClick={savePolicy}>
                Save Policy
              </Button>
            </Stack>
          </>
        )}
      </CardContent>
    </Card>
  );
};
