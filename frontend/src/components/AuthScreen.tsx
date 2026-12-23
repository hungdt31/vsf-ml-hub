import React, { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  IconButton,
  InputAdornment,
  Link,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import PersonOutlineIcon from "@mui/icons-material/PersonOutlined";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { apiFetch, setAuthToken } from "../api";
import { User } from "../types";

interface Props {
  onAuthenticated: (user: User) => void;
}

const DEMO_ACCOUNTS = [
  { label: "Admin VSF", role: "Quản trị viên", email: "admin@vsf.vn" },
  { label: "Trần Minh", role: "Trưởng nhóm GSM", email: "minh.tran@vsf.vn" },
  { label: "Nguyễn An", role: "Nhân viên GSM", email: "an.nguyen@vsf.vn" },
  { label: "Hoàng Nam", role: "Nhân viên VinFast", email: "nam.hoang@vsf.vn" },
];

export const AuthScreen: React.FC<Props> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("Data Scientist");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const path = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body = mode === "login" ? { email, password } : { name, email, password, title };
      const data = await apiFetch<{ token: string; user: User }>(path, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Đăng nhập thất bại");
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setError(null);
    setBusy(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: demoEmail, password: "123456" }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Lỗi đăng nhập demo");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "#F8F9FB",
        px: 2,
        py: 5,
      }}
    >
      <Box sx={{ width: "100%", maxWidth: 440 }}>
        <Box sx={{ textAlign: "center", mb: 3 }}>
          <Typography variant="h4" sx={{ color: "#20BEFF", fontWeight: 800 }}>
            VSF_MLflow
          </Typography>
          <Typography variant="h6" sx={{ mt: 1.5 }}>
            {mode === "login" ? "Welcome back!" : "Create your account"}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {mode === "login"
              ? "Đăng nhập vào không gian làm việc ML của team bạn."
              : "Đăng ký tài khoản mới để tham gia VSF MLFlow."}
          </Typography>
        </Box>

        <Card elevation={0} sx={{ boxShadow: "0 8px 28px rgba(15, 23, 42, 0.06)", borderColor: "#E6E8EC" }}>
          <CardContent sx={{ p: 3.25 }}>
            <Tabs
              value={mode}
              onChange={(_, v) => {
                setMode(v);
                setError(null);
              }}
              variant="fullWidth"
              sx={{
                mb: 3,
                minHeight: 40,
                p: 0.5,
                borderRadius: 3,
                bgcolor: "#F1F3F4",
                "& .MuiTabs-indicator": { display: "none" },
                "& .MuiTab-root": {
                  minHeight: 34,
                  borderRadius: 2.5,
                  textTransform: "none",
                  fontWeight: 600,
                  fontSize: 13.5,
                  color: "#5F6368",
                  "&.Mui-selected": {
                    bgcolor: "#FFFFFF",
                    color: "#202124",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
                  },
                },
              }}
            >
              <Tab label="Sign In" value="login" />
              <Tab label="Register" value="register" />
            </Tabs>

            <Box component="form" onSubmit={submit}>
              <Stack spacing={2.25}>
                {mode === "register" && (
                  <>
                    <Box>
                      <Typography variant="caption" sx={{ display: "block", fontWeight: 600, color: "#3C4043", mb: 0.75 }}>
                        Họ và tên <Box component="span" sx={{ color: "#D93025" }}>*</Box>
                      </Typography>
                      <TextField
                        required
                        fullWidth
                        placeholder="Nguyễn Văn A"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        sx={{ "& .MuiInputBase-root": { height: 44, fontSize: 14 } }}
                        slotProps={{
                          input: {
                            startAdornment: (
                              <InputAdornment position="start">
                                <PersonOutlineIcon sx={{ fontSize: 19, color: "#80868B" }} />
                              </InputAdornment>
                            ),
                          },
                        }}
                      />
                    </Box>
                    <Box>
                      <Typography variant="caption" sx={{ display: "block", fontWeight: 600, color: "#3C4043", mb: 0.75 }}>
                        Chức danh
                      </Typography>
                      <TextField
                        fullWidth
                        placeholder="Data Scientist / ML Engineer"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        sx={{ "& .MuiInputBase-root": { height: 44, fontSize: 14 } }}
                      />
                    </Box>
                  </>
                )}

                <Box>
                  <Typography variant="caption" sx={{ display: "block", fontWeight: 600, color: "#3C4043", mb: 0.75 }}>
                    Email <Box component="span" sx={{ color: "#D93025" }}>*</Box>
                  </Typography>
                  <TextField
                    required
                    fullWidth
                    type="email"
                    autoComplete="email"
                    placeholder="name@vsf.vn"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    sx={{ "& .MuiInputBase-root": { height: 44, fontSize: 14 } }}
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <EmailOutlinedIcon sx={{ fontSize: 19, color: "#80868B" }} />
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                </Box>

                <Box>
                  <Typography variant="caption" sx={{ display: "block", fontWeight: 600, color: "#3C4043", mb: 0.75 }}>
                    Mật khẩu <Box component="span" sx={{ color: "#D93025" }}>*</Box>
                  </Typography>
                  <TextField
                    required
                    fullWidth
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder="Nhập mật khẩu..."
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    sx={{ "& .MuiInputBase-root": { height: 44, fontSize: 14 } }}
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <KeyOutlinedIcon sx={{ fontSize: 19, color: "#80868B" }} />
                          </InputAdornment>
                        ),
                        endAdornment: (
                          <InputAdornment position="end">
                            <IconButton
                              size="small"
                              edge="end"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                              sx={{ color: "#80868B" }}
                            >
                              {showPassword ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
                            </IconButton>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                </Box>

                {error && <Alert severity="error" sx={{ borderRadius: 2.5 }}>{error}</Alert>}

                <Button
                  type="submit"
                  variant="contained"
                  color="primary"
                  size="large"
                  disabled={busy}
                  endIcon={<ArrowForwardIcon />}
                  fullWidth
                  sx={{ height: 44, mt: 0.5, fontSize: 14.5 }}
                >
                  {busy ? "Đang xử lý..." : mode === "login" ? "Sign In" : "Register"}
                </Button>
              </Stack>
            </Box>

            {mode === "login" && (
              <>
                <Divider sx={{ my: 2.5 }} />
                <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between",  mb: 1.5 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                    Đăng nhập nhanh tài khoản Demo
                  </Typography>
                  <Typography variant="caption" sx={{ fontFamily: "monospace" }} color="text.secondary">
                    pw: 123456
                  </Typography>
                </Stack>
                <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>
                  {DEMO_ACCOUNTS.map((acc) => (
                    <Button
                      key={acc.email}
                      variant="outlined"
                      disabled={busy}
                      onClick={() => quickLogin(acc.email)}
                      sx={{
                        borderRadius: 2.5,
                        borderColor: "#DADCE0",
                        justifyContent: "flex-start",
                        textAlign: "left",
                        py: 1,
                        px: 1.5,
                      }}
                    >
                      <Box>
                        <Typography variant="caption" color="text.primary" sx={{ fontWeight: 700, display: "block" }}>
                          {acc.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block",  fontSize: 10.5 }}>
                          {acc.role}
                        </Typography>
                      </Box>
                    </Button>
                  ))}
                </Box>
              </>
            )}
          </CardContent>
        </Card>

        <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 2.5 }}>
          {mode === "login" ? (
            <>
              Chưa có tài khoản?{" "}
              <Link component="button" underline="always" sx={{ fontWeight: 700 }} onClick={() => setMode("register")}>
                Register
              </Link>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <Link component="button" underline="always" sx={{ fontWeight: 700 }} onClick={() => setMode("login")}>
                Sign In
              </Link>
            </>
          )}
        </Typography>
      </Box>
    </Box>
  );
};
