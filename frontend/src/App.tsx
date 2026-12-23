import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Divider,
  Fab,
  FormControl,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
import AssignmentTurnedInOutlinedIcon from "@mui/icons-material/AssignmentTurnedInOutlined";
import BarChartOutlinedIcon from "@mui/icons-material/BarChartOutlined";
import BoltOutlinedIcon from "@mui/icons-material/BoltOutlined";
import CodeIcon from "@mui/icons-material/Code";
import LogoutIcon from "@mui/icons-material/Logout";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import MenuIcon from "@mui/icons-material/Menu";
import PolicyOutlinedIcon from "@mui/icons-material/PolicyOutlined";
import SearchIcon from "@mui/icons-material/Search";
import StorageOutlinedIcon from "@mui/icons-material/StorageOutlined";
import ViewInArOutlinedIcon from "@mui/icons-material/ViewInArOutlined";
import { apiFetch, clearAuthToken, getAuthToken } from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { CopilotPane, CuteBotIcon } from "./components/CopilotPane";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { DatasetsPage } from "./pages/DatasetsPage";
import { InferencePage } from "./pages/InferencePage";
import { KnowledgeBasePage } from "./pages/KnowledgeBasePage";
import { ModelsPage } from "./pages/ModelsPage";
import { NotebooksPage } from "./pages/NotebooksPage";
import { ProposalsPage } from "./pages/ProposalsPage";
import { AdminPage } from "./pages/admin/AdminPage";
import { TracesPage } from "./pages/traces/TracesPage";
import { MLModel, PageId, User, Workspace } from "./types";

const NAV_ITEMS: { id: PageId; path: string; label: string; icon: React.ReactNode }[] = [
  { id: "datasets", path: "/datasets", label: "Datasets", icon: <StorageOutlinedIcon fontSize="small" /> },
  { id: "models", path: "/models", label: "Models", icon: <ViewInArOutlinedIcon fontSize="small" /> },
  { id: "notebooks", path: "/code", label: "Code", icon: <CodeIcon fontSize="small" /> },
  { id: "inference", path: "/inference", label: "Inference", icon: <BoltOutlinedIcon fontSize="small" /> },
  { id: "stats", path: "/analytics", label: "Analytics", icon: <BarChartOutlinedIcon fontSize="small" /> },
  { id: "traces", path: "/traces", label: "Traces & Logs", icon: <PolicyOutlinedIcon fontSize="small" /> },
  { id: "proposals", path: "/proposals", label: "Proposals", icon: <AssignmentTurnedInOutlinedIcon fontSize="small" /> },
];

const PAGE_TO_PATH: Record<PageId, string> = {
  datasets: "/datasets",
  models: "/models",
  notebooks: "/code",
  inference: "/inference",
  stats: "/analytics",
  traces: "/traces",
  proposals: "/proposals",
  admin: "/admin",
  knowledge: "/knowledge",
};

const PAGE_TITLES: Record<PageId, string> = {
  datasets: "Datasets",
  models: "Models",
  notebooks: "Code",
  inference: "Inference",
  stats: "Analytics",
  traces: "Traces & Logs",
  proposals: "Proposals",
  admin: "Team Admin",
  knowledge: "Knowledge Base",
};

function parsePageFromPath(pathname: string): PageId {
  const clean = pathname.replace(/\/+$/, "").toLowerCase();
  if (clean === "/models") return "models";
  if (clean === "/code" || clean === "/notebooks") return "notebooks";
  if (clean === "/inference") return "inference";
  if (clean === "/analytics" || clean === "/stats") return "stats";
  if (clean === "/traces" || clean === "/logs") return "traces";
  if (clean === "/proposals") return "proposals";
  if (clean === "/admin") return "admin";
  if (clean === "/knowledge") return "knowledge";
  return "datasets";
}

const WS_STORAGE_KEY = "vsf_mlflow_active_ws";

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWsId, setActiveWsId] = useState<string>(() => localStorage.getItem(WS_STORAGE_KEY) || "");
  const [activePage, setActivePage] = useState<PageId>(() => parsePageFromPath(window.location.pathname));
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [createAnchor, setCreateAnchor] = useState<null | HTMLElement>(null);
  const [createSignal, setCreateSignal] = useState<{ page: PageId; n: number }>({ page: "datasets", n: 0 });
  const [search, setSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [prefillModel, setPrefillModel] = useState<MLModel | null>(null);
  const [openaiModel, setOpenaiModel] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const showToast = (type: "ok" | "err", text: string) => setToast({ type, text });

  const navigate = useCallback((page: PageId, replace = false) => {
    const targetPath = PAGE_TO_PATH[page];
    if (window.location.pathname !== targetPath) {
      if (replace) window.history.replaceState({ page }, "", targetPath);
      else window.history.pushState({ page }, "", targetPath);
    }
    setActivePage(page);
  }, []);

  useEffect(() => {
    const onPopState = () => setActivePage(parsePageFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    if ((activePage === "admin" || activePage === "knowledge") && !currentUser.is_admin) {
      navigate("datasets", true);
      return;
    }
    const targetPath = PAGE_TO_PATH[activePage];
    if (window.location.pathname === "/" || window.location.pathname === "/login") {
      window.history.replaceState({ page: activePage }, "", targetPath);
    }
    document.title = `${PAGE_TITLES[activePage]} — VSF_MLflow`;
  }, [activePage, currentUser, navigate]);

  useEffect(() => {
    if (activeWsId) localStorage.setItem(WS_STORAGE_KEY, activeWsId);
  }, [activeWsId]);

  useEffect(() => {
    if (!getAuthToken()) {
      setAuthChecked(true);
      return;
    }
    apiFetch<User>("/api/auth/me")
      .then((u) => setCurrentUser(u))
      .catch(() => clearAuthToken())
      .finally(() => setAuthChecked(true));
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!currentUser) return;
    const [wsList, health] = await Promise.all([
      apiFetch<Workspace[]>("/api/workspaces"),
      fetch("/api/health").then((r) => r.json()).catch(() => null),
    ]);
    setWorkspaces(wsList);
    if (health?.openai_configured) setOpenaiModel(health.openai_model);
    if (wsList.length > 0) {
      setActiveWsId((prev) => (wsList.some((w) => w.id === prev) ? prev : wsList[0].id));
    } else {
      setActiveWsId("");
    }
    if (currentUser.is_admin) {
      apiFetch<User[]>("/api/users").then(setUsers).catch(() => {});
    }
  }, [currentUser]);

  useEffect(() => {
    loadWorkspaceData().catch(() => {});
  }, [loadWorkspaceData, refreshKey]);

  const handleLogout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    clearAuthToken();
    localStorage.removeItem(WS_STORAGE_KEY);
    setCurrentUser(null);
    setWorkspaces([]);
    setActiveWsId("");
    navigate("datasets", true);
  };

  if (!authChecked) {
    return (
      <Box sx={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Typography variant="body2" color="text.secondary">Loading...</Typography>
      </Box>
    );
  }

  if (!currentUser) {
    return <AuthScreen onAuthenticated={(u) => setCurrentUser(u)} />;
  }

  const activeWs = workspaces.find((w) => w.id === activeWsId) || null;
  const isAdmin = !!currentUser.is_admin;
  const initials = currentUser.name
    .split(" ")
    .map((p) => p[0])
    .slice(-2)
    .join("")
    .toUpperCase();

  const triggerCreate = (targetPage: PageId) => {
    setCreateAnchor(null);
    navigate(targetPage);
    setCreateSignal((prev) => ({ page: targetPage, n: prev.n + 1 }));
  };

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, page: PageId) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault();
      navigate(page);
    }
  };

  return (
    <Box sx={{ display: "flex", height: "100vh", width: "100vw", overflow: "hidden", bgcolor: "#FFFFFF" }}>
      <Snackbar
        open={!!toast}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        {toast ? (
          <Alert severity={toast.type === "ok" ? "success" : "error"} variant="filled" onClose={() => setToast(null)}>
            {toast.text}
          </Alert>
        ) : undefined}
      </Snackbar>

      {/* COLUMN 1: MUI LEFT NAVIGATION RAIL */}
      {sidebarOpen && (
        <Box
          sx={{
            width: 248,
            flexShrink: 0,
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            borderRight: 1,
            borderColor: "divider",
            bgcolor: "#FFFFFF",
            px: 1.5,
            py: 1.5,
          }}
        >
          <Box sx={{ overflowY: "auto" }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center",  px: 1, mb: 2 }}>
              <IconButton size="small" onClick={() => setSidebarOpen(false)}>
                <MenuIcon />
              </IconButton>
              <Typography variant="h5" noWrap sx={{ color: "#20BEFF", fontWeight: 800, fontSize: "1.35rem" }}>
                VSF_MLflow
              </Typography>
            </Stack>

            {/* Kaggle "+ Create" MUI Button */}
            <Box sx={{ px: 0.5, mb: 2 }}>
              <Button
                variant="outlined"
                startIcon={<AddIcon sx={{ color: "#20BEFF" }} />}
                onClick={(e) => setCreateAnchor(e.currentTarget)}
                sx={{
                  px: 2.5,
                  py: 1,
                  borderColor: "#DADCE0",
                  boxShadow: "0 1px 3px rgba(60,64,67,0.15)",
                  "&:hover": { bgcolor: "#F8F9FA", boxShadow: "0 2px 6px rgba(60,64,67,0.2)" },
                }}
              >
                Create
              </Button>
              <Menu anchorEl={createAnchor} open={Boolean(createAnchor)} onClose={() => setCreateAnchor(null)}>
                <MenuItem onClick={() => triggerCreate("datasets")}>New Dataset</MenuItem>
                <MenuItem onClick={() => triggerCreate("notebooks")}>New Notebook</MenuItem>
                <MenuItem onClick={() => triggerCreate("proposals")}>New Proposal</MenuItem>
                {isAdmin && <MenuItem onClick={() => triggerCreate("admin")}>New Team Workspace</MenuItem>}
              </Menu>
            </Box>

            {/* Team Workspace Picker */}
            <Box sx={{ px: 0.5, mb: 2 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700,  px: 1, display: "block", mb: 0.5 }}>
                WORKSPACE
              </Typography>
              {workspaces.length > 0 ? (
                <FormControl fullWidth size="small">
                  <Select value={activeWsId} onChange={(e) => setActiveWsId(e.target.value)}>
                    {workspaces.map((w) => (
                      <MenuItem key={w.id} value={w.id}>
                        [{w.pnl.toUpperCase()}] {w.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              ) : (
                <Alert severity="warning" sx={{ py: 0.5, fontSize: 11 }}>
                  Chưa được Admin gán vào team nào.
                </Alert>
              )}
            </Box>

            <List component="nav" aria-label="Main navigation" disablePadding>
              {NAV_ITEMS.map((item) => {
                const selected = activePage === item.id;
                return (
                  <ListItemButton
                    key={item.id}
                    component="a"
                    href={item.path}
                    selected={selected}
                    onClick={(e: React.MouseEvent<HTMLAnchorElement>) => handleNavClick(e, item.id)}
                    sx={{
                      borderRadius: 9999,
                      mb: 0.5,
                      py: 0.85,
                      color: "inherit",
                      textDecoration: "none",
                      "&.Mui-selected": { bgcolor: "#E8F7FF", color: "#202124" },
                      "&.Mui-selected:hover": { bgcolor: "#D8F2FF" },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 36, color: selected ? "#20BEFF" : "#5F6368" }}>
                      {item.icon}
                    </ListItemIcon>
                    <ListItemText
                      primary={item.label}
                      slotProps={{ primary: { sx: { fontSize: 13.5, fontWeight: selected ? 700 : 500 } } }}
                    />
                  </ListItemButton>
                );
              })}

              {isAdmin && (
                <>
                  <Divider sx={{ my: 1 }} />
                  <ListItemButton
                    component="a"
                    href={PAGE_TO_PATH.admin}
                    selected={activePage === "admin"}
                    onClick={(e: React.MouseEvent<HTMLAnchorElement>) => handleNavClick(e, "admin")}
                    sx={{
                      borderRadius: 9999,
                      mb: 0.5,
                      py: 0.85,
                      color: "inherit",
                      textDecoration: "none",
                      "&.Mui-selected": { bgcolor: "#E8F7FF", color: "#202124" },
                      "&.Mui-selected:hover": { bgcolor: "#D8F2FF" },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 36, color: activePage === "admin" ? "#20BEFF" : "#5F6368" }}>
                      <AdminPanelSettingsOutlinedIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText
                      primary="Admin"
                      slotProps={{ primary: { sx: { fontSize: 13.5, fontWeight: activePage === "admin" ? 700 : 500 } } }}
                    />
                  </ListItemButton>
                  <ListItemButton
                    component="a"
                    href={PAGE_TO_PATH.knowledge}
                    selected={activePage === "knowledge"}
                    onClick={(e: React.MouseEvent<HTMLAnchorElement>) => handleNavClick(e, "knowledge")}
                    sx={{
                      borderRadius: 9999,
                      py: 0.85,
                      color: "inherit",
                      textDecoration: "none",
                      "&.Mui-selected": { bgcolor: "#E8F7FF", color: "#202124" },
                      "&.Mui-selected:hover": { bgcolor: "#D8F2FF" },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 36, color: activePage === "knowledge" ? "#20BEFF" : "#5F6368" }}>
                      <MenuBookOutlinedIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText
                      primary="Knowledge Base"
                      slotProps={{ primary: { sx: { fontSize: 13.5, fontWeight: activePage === "knowledge" ? 700 : 500 } } }}
                    />
                  </ListItemButton>
                </>
              )}
            </List>
          </Box>

          <Box sx={{ borderTop: 1, borderColor: "divider", pt: 1.25 }}>
            <ListItemButton
              onClick={handleLogout}
              sx={{
                borderRadius: 9999,
                py: 0.9,
                color: "#5F6368",
                "&:hover": { bgcolor: "#FEF2F2", color: "#C62828" },
                "&:hover .MuiListItemIcon-root": { color: "#C62828" },
              }}
            >
              <ListItemIcon sx={{ minWidth: 36, color: "#5F6368" }}>
                <LogoutIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Đăng xuất"
                slotProps={{ primary: { sx: { fontSize: 13.5, fontWeight: 600 } } }}
              />
            </ListItemButton>
          </Box>
        </Box>
      )}

      {/* COLUMN 2: CENTER MAIN WORKSPACE */}
      <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <AppBar position="static" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: "divider" }}>
          <Toolbar sx={{ gap: 2, justifyContent: "space-between" }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center",  flex: 1, maxWidth: 560 }}>
              {!sidebarOpen && (
                <IconButton onClick={() => setSidebarOpen(true)}>
                  <MenuIcon />
                </IconButton>
              )}
              <TextField
                fullWidth
                size="small"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search datasets, models, code, traces..."
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    sx: { borderRadius: 9999 },
                  },
                }}
              />
            </Stack>

            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Avatar sx={{ width: 32, height: 32, bgcolor: "#202124", fontSize: 12, fontWeight: 700 }}>
                {initials}
              </Avatar>
              <Box sx={{ lineHeight: 1.2 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>
                  {currentUser.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10.5 }}>
                  {isAdmin ? "Admin" : activeWs?.my_role === "lead" ? "Team Lead" : "Member"}
                </Typography>
              </Box>
            </Stack>
          </Toolbar>
        </AppBar>

        <Box component="main" sx={{ flex: 1, overflowY: "auto", px: { xs: 2.5, sm: 4 }, py: 3 }}>
          <Box sx={{ maxWidth: 1180, mx: "auto" }}>
            {activePage === "admin" && isAdmin ? (
              <AdminPage
                users={users}
                workspaces={workspaces}
                onRefreshAll={() => setRefreshKey((k) => k + 1)}
                onToast={showToast}
              />
            ) : activePage === "knowledge" && isAdmin ? (
              <KnowledgeBasePage
                workspaces={workspaces}
                query={search.trim().toLowerCase()}
                onToast={showToast}
              />
            ) : !activeWs ? (
              <Paper variant="outlined" sx={{ p: 5, textAlign: "center", bgcolor: "#F8F9FA", borderRadius: 4 }}>
                <Typography variant="subtitle1">Chào {currentUser.name}!</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Tài khoản của bạn chưa được Admin gán vào không gian làm việc nào.
                </Typography>
              </Paper>
            ) : (
              <>
                {activePage === "datasets" && (
                  <DatasetsPage
                    ws={activeWs}
                    query={search.trim().toLowerCase()}
                    openCreateSignal={createSignal.page === "datasets" ? createSignal.n : 0}
                    onToast={showToast}
                  />
                )}
                {activePage === "models" && (
                  <ModelsPage
                    ws={activeWs}
                    query={search.trim().toLowerCase()}
                    onProposeModel={(m) => {
                      setPrefillModel(m);
                      navigate("proposals");
                    }}
                  />
                )}
                {activePage === "notebooks" && (
                  <NotebooksPage
                    ws={activeWs}
                    query={search.trim().toLowerCase()}
                    openCreateSignal={createSignal.page === "notebooks" ? createSignal.n : 0}
                    onToast={showToast}
                  />
                )}
                {activePage === "inference" && <InferencePage ws={activeWs} onToast={showToast} />}
                {activePage === "stats" && <AnalyticsPage ws={activeWs} />}
                {activePage === "traces" && <TracesPage ws={activeWs} query={search.trim().toLowerCase()} />}
                {activePage === "proposals" && (
                  <ProposalsPage
                    ws={activeWs}
                    prefillModel={prefillModel}
                    onClearPrefill={() => setPrefillModel(null)}
                    openCreateSignal={createSignal.page === "proposals" ? createSignal.n : 0}
                    refreshKey={refreshKey}
                    onChanged={() => setRefreshKey((k) => k + 1)}
                    onToast={showToast}
                  />
                )}
              </>
            )}
          </Box>
        </Box>
      </Box>

      {/* COLUMN 3: RESIZABLE AI ASSISTANT */}
      <CopilotPane
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        workspace={activeWs}
        onProposalSubmitted={() => {
          showToast("ok", "Đã gửi đề xuất từ AI Assistant sang mục Proposals!");
          setRefreshKey((k) => k + 1);
          navigate("proposals");
        }}
        openaiModel={openaiModel}
      />

      {/* FLOATING CUTE BOT BUTTON (Fixed bottom-right when AI Assistant is closed) */}
      {!copilotOpen && (
        <Tooltip title="Mở AI Assistant" placement="left">
          <Fab
            onClick={() => setCopilotOpen(true)}
            aria-label="Open AI Assistant"
            sx={{
              position: "fixed",
              bottom: 24,
              right: 24,
              zIndex: 1200,
              width: 58,
              height: 58,
              bgcolor: "#FFFFFF",
              color: "#202124",
              border: "2px solid #20BEFF",
              boxShadow: "0 8px 24px rgba(32, 190, 255, 0.28)",
              transition: "transform 0.18s ease, box-shadow 0.18s ease",
              "&:hover": {
                bgcolor: "#F5FBFF",
                transform: "translateY(-3px) scale(1.05)",
                boxShadow: "0 12px 28px rgba(32, 190, 255, 0.38)",
              },
            }}
          >
            <CuteBotIcon size={34} />
          </Fab>
        </Tooltip>
      )}
    </Box>
  );
}
