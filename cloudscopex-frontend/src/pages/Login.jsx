import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Divider,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import API from "../api";
import cloudScopeXLogo from "../images/CloudScopeX.png";

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSignup = mode === "signup";
  const canSubmit = useMemo(() => {
    // Keep validation minimal client-side; backend remains the source of truth for auth errors.
    if (!email.trim() || !password.trim()) return false;
    if (isSignup && !organizationName.trim()) return false;
    return true;
  }, [email, password, organizationName, isSignup]);

  const submit = async () => {
    setError("");
    setIsSubmitting(true);

    try {
      // Login and signup share the same post-auth behavior (store token, enter app shell).
      const endpoint = isSignup ? "/auth/signup" : "/auth/login";
      const payload = isSignup
        ? {
            organization_name: organizationName.trim(),
            email: email.trim(),
            password,
          }
        : {
            email: email.trim(),
            password,
          };

      const res = await API.post(endpoint, payload);
      localStorage.setItem("token", res.data.access_token);
      // Persist email locally so the app shell can show a user label without a dedicated /me endpoint yet.
      localStorage.setItem("user_email", email.trim());
      if (res.data.role) {
        localStorage.setItem("role", res.data.role);
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError(err?.response?.data?.detail || "Authentication failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        height: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        px: 2,
        background:
          "radial-gradient(circle at 15% 10%, #164e63 0, transparent 34%), radial-gradient(circle at 85% 90%, #3f6212 0, transparent 30%), #020617",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          maxWidth: 420,
          p: 3,
          borderRadius: 3,
          bgcolor: "rgba(7, 15, 31, 0.72)",
          border: "1px solid rgba(255,255,255,0.10)",
          color: "white",
          backdropFilter: "blur(12px)",
          boxShadow: "0 28px 80px rgba(2,6,23,0.5)",
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.25 }}>
          <Box
            component="img"
            src={cloudScopeXLogo}
            alt="CloudScopeX"
            sx={{
              width: { xs: 190, sm: 220 },
              height: "auto",
              objectFit: "contain",
              filter: "drop-shadow(0 6px 18px rgba(14,165,233,0.18))",
            }}
          />
        </Stack>
        <Typography sx={{ color: "rgba(226,232,240,0.76)", mb: 2 }}>
          Intelligent cloud monitoring and cost optimization platform.
        </Typography>
        <Divider sx={{ borderColor: "rgba(255,255,255,0.08)", mb: 2 }} />

        <Tabs
          value={mode}
          onChange={(_, value) => {
            setMode(value);
            setError("");
          }}
          textColor="inherit"
          indicatorColor="primary"
          sx={{
            mb: 2,
            "& .MuiTab-root": {
              color: "rgba(226,232,240,0.72)",
              textTransform: "none",
              fontWeight: 700,
              minHeight: 42,
            },
            "& .Mui-selected": { color: "#e0f2fe !important" },
            "& .MuiTabs-indicator": {
              background: "linear-gradient(90deg, #38bdf8, #2563eb)",
              height: 3,
              borderRadius: 99,
            },
          }}
        >
          <Tab label="Login" value="login" />
          <Tab label="Create Account" value="signup" />
        </Tabs>

        <Stack spacing={2}>
          {isSignup && (
            <TextField
              fullWidth
              label="Organization Name"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              autoComplete="organization"
              sx={fieldSx}
            />
          )}

          <TextField
            fullWidth
            label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            sx={fieldSx}
          />

          <TextField
            fullWidth
            type="password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isSignup ? "new-password" : "current-password"}
            sx={fieldSx}
          />

          {error && <Alert severity="error">{error}</Alert>}

          <Button
            fullWidth
            variant="contained"
            disabled={!canSubmit || isSubmitting}
            onClick={submit}
            sx={{
              fontWeight: 800,
              py: 1.2,
              textTransform: "none",
              borderRadius: 2.5,
              background: "linear-gradient(135deg, #2563eb, #0ea5e9)",
              boxShadow: "0 12px 24px rgba(14,165,233,0.25)",
            }}
          >
            {isSubmitting ? "Please wait..." : isSignup ? "Create account" : "Login"}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}

const fieldSx = {
  // Shared dark-field styling keeps login/signup controls readable against the glass card surface.
  "& .MuiInputLabel-root": { color: "rgba(226,232,240,0.72)" },
  "& .MuiInputLabel-root.Mui-focused": { color: "#7dd3fc" },
  "& .MuiOutlinedInput-root": {
    color: "#f8fafc",
    bgcolor: "rgba(255,255,255,0.03)",
    borderRadius: 2.2,
    "& fieldset": { borderColor: "rgba(255,255,255,0.12)" },
    "&:hover fieldset": { borderColor: "rgba(125,211,252,0.35)" },
    "&.Mui-focused fieldset": { borderColor: "rgba(56,189,248,0.55)" },
  },
};
