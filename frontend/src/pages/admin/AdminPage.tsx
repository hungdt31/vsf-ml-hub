import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
import CreateNewFolderOutlinedIcon from "@mui/icons-material/CreateNewFolderOutlined";
import PersonAddAltOutlinedIcon from "@mui/icons-material/PersonAddAltOutlined";
import { apiFetch } from "../../api";
import { PnL, PnlItem, User, Workspace } from "../../types";
import { PnlRegistryCard } from "./PnlRegistryCard";
import { WorkspaceAdminCard } from "./WorkspaceAdminCard";

export const AdminPage: React.FC<{
  users: User[];
  workspaces: Workspace[];
  onRefreshAll: () => void;
  onToast: (t: "ok" | "err", m: string) => void;
}> = ({ users, workspaces, onRefreshAll, onToast }) => {
  const [pnls, setPnls] = useState<PnlItem[]>([]);
  const [wsName, setWsName] = useState("");
  const [wsPnl, setWsPnl] = useState<PnL>("");
  const [wsDesc, setWsDesc] = useState("");

  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPassword, setUPassword] = useState("123456");
  const [uTitle, setUTitle] = useState("Data Scientist");

  const loadPnls = () => {
    apiFetch<PnlItem[]>("/api/pnls")
      .then((list) => {
        setPnls(list);
        setWsPnl((prev) => (prev && list.some((p) => p.code === prev) ? prev : list[0]?.code || ""));
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadPnls();
  }, [workspaces]);

  const handleChanged = () => {
    loadPnls();
    onRefreshAll();
  };

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: wsName, pnl: wsPnl, description: wsDesc }),
      });
      setWsName("");
      setWsDesc("");
      onToast("ok", "Đã tạo không gian làm việc mới!");
      handleChanged();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi");
    }
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/users", {
        method: "POST",
        body: JSON.stringify({ name: uName, email: uEmail, password: uPassword, title: uTitle }),
      });
      setUName("");
      setUEmail("");
      onToast("ok", "Đã tạo tài khoản thành viên mới.");
      onRefreshAll();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi");
    }
  };

  const nonAdminUsers = users.filter((u) => !u.is_admin);

  return (
    <Stack spacing={3}>
      <Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <AdminPanelSettingsOutlinedIcon sx={{ color: "#20BEFF" }} />
          <Typography variant="h5">Team Admin</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Quản lý đơn vị PnL, không gian làm việc, phân quyền thành viên và cấu hình AI Guardrails (Policy-as-Data).
        </Typography>
      </Box>

      <PnlRegistryCard pnls={pnls} onChanged={handleChanged} onToast={onToast} />

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, gap: 2.5 }}>
        <Card>
          <CardContent component="form" onSubmit={createWorkspace}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 2 }}>
              <CreateNewFolderOutlinedIcon fontSize="small" sx={{ color: "#20BEFF" }} />
              <Typography variant="subtitle2">Create Team Workspace</Typography>
            </Stack>
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1.5}>
                <TextField required size="small" fullWidth label="Tên team" value={wsName} onChange={(e) => setWsName(e.target.value)} />
                <FormControl size="small" sx={{ minWidth: 150 }}>
                  <InputLabel>PnL</InputLabel>
                  <Select required value={wsPnl} label="PnL" onChange={(e) => setWsPnl(e.target.value)}>
                    {pnls.map((p) => (
                      <MenuItem key={p.id} value={p.code}>
                        {p.name} ({p.code.toUpperCase()})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>
              <TextField size="small" fullWidth label="Mô tả bài toán ML" value={wsDesc} onChange={(e) => setWsDesc(e.target.value)} />
              <Box>
                <Button type="submit" variant="contained" size="small">
                  Create Workspace
                </Button>
              </Box>
            </Stack>
          </CardContent>
        </Card>

        <Card>
          <CardContent component="form" onSubmit={createUser}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 2 }}>
              <PersonAddAltOutlinedIcon fontSize="small" sx={{ color: "#20BEFF" }} />
              <Typography variant="subtitle2">Create User Account</Typography>
            </Stack>
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1.5}>
                <TextField required size="small" fullWidth label="Họ và tên" value={uName} onChange={(e) => setUName(e.target.value)} />
                <TextField required type="email" size="small" fullWidth label="Email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} />
              </Stack>
              <Stack direction="row" spacing={1.5}>
                <TextField size="small" fullWidth label="Chức danh" value={uTitle} onChange={(e) => setUTitle(e.target.value)} />
                <TextField required type="password" size="small" fullWidth label="Mật khẩu" value={uPassword} onChange={(e) => setUPassword(e.target.value)} />
              </Stack>
              <Box>
                <Button type="submit" variant="contained" size="small">
                  Create User
                </Button>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      </Box>

      <Stack spacing={2}>
        {workspaces.map((w) => (
          <WorkspaceAdminCard
            key={w.id}
            workspace={w}
            pnls={pnls}
            nonAdminUsers={nonAdminUsers}
            onChanged={handleChanged}
            onToast={onToast}
          />
        ))}
      </Stack>
    </Stack>
  );
};
