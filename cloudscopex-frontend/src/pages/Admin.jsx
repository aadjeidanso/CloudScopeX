import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import API from "../api";
const mutedText = "rgba(226,232,240,0.72)";
const cardSx = {
  bgcolor: "rgba(255,255,255,0.06)",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 3,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.02)",
};
const darkFieldSx = {
  "& .MuiInputLabel-root": { color: "rgba(226,232,240,0.7)" },
  "& .MuiInputLabel-root.Mui-focused": { color: "#7dd3fc" },
  "& .MuiOutlinedInput-root": {
    color: "#f8fafc",
    bgcolor: "rgba(255,255,255,0.03)",
    borderRadius: 2,
    "& fieldset": { borderColor: "rgba(255,255,255,0.12)" },
    "&:hover fieldset": { borderColor: "rgba(125,211,252,0.35)" },
    "&.Mui-focused fieldset": { borderColor: "rgba(56,189,248,0.55)" },
  },
};

export default function Admin() {
  const [apiKeys, setApiKeys] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [keyName, setKeyName] = useState("");
  const [newApiKey, setNewApiKey] = useState("");
  const [notificationStatus, setNotificationStatus] = useState(null);
  const [notice, setNotice] = useState({ open: false, type: "success", message: "" });

  const openNotice = (type, message) => setNotice({ open: true, type, message });

  const load = useCallback(async () => {
    try {
      // Admin page pulls diagnostics + audit + API keys together so operators can troubleshoot from one screen.
      const [keyRes, logRes, notifRes] = await Promise.all([
        API.get("/api-keys"),
        API.get("/audit-logs?limit=50"),
        API.get("/notifications/status"),
      ]);
      setApiKeys(keyRes.data || []);
      setAuditLogs(logRes.data || []);
      setNotificationStatus(notifRes.data || null);
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Admin data load failed");
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const createApiKey = async () => {
    try {
      // The backend only returns the raw key once, so we surface it immediately after creation.
      const res = await API.post("/api-keys", { name: keyName.trim() });
      setNewApiKey(res.data.api_key || "");
      setKeyName("");
      openNotice("success", "API key created. Copy it now.");
      await load();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Failed to create API key");
    }
  };

  const revokeApiKey = async (id) => {
    try {
      // Refresh after revoke keeps the list authoritative (especially if multiple admins are active).
      await API.post(`/api-keys/${id}/revoke`);
      openNotice("success", "API key revoked");
      await load();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Failed to revoke key");
    }
  };

  const sendNotificationTest = async () => {
    try {
      // Test endpoint returns delivery flags so we can diagnose Slack vs Email independently.
      const res = await API.post("/notifications/test");
      openNotice(
        "success",
        `Test sent. Slack=${res.data.slack_sent ? "ok" : "failed"} Email=${res.data.email_sent ? "ok" : "failed"}`
      );
      await load();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Notification test failed");
    }
  };

  return (
    <Box sx={{ color: "#f8fafc" }}>
      <Typography variant="h4" sx={{ color: "white", fontWeight: 900 }}>
        Admin
      </Typography>
      <Typography sx={{ color: mutedText, mt: 0.5, mb: 2 }}>
        API keys, notification diagnostics, and audit trail.
      </Typography>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={6}>
          <Card sx={cardSx}>
            <CardContent>
              <Typography sx={{ color: "white", fontWeight: 900, mb: 1 }}>Notification Status</Typography>
              <Typography sx={{ color: mutedText }}>
                Enabled: {notificationStatus?.enabled ? "true" : "false"}
              </Typography>
              <Typography sx={{ color: mutedText }}>
                Slack configured: {notificationStatus?.slack_configured ? "true" : "false"}
              </Typography>
              <Typography sx={{ color: mutedText, mb: 1 }}>
                Email configured: {notificationStatus?.email_configured ? "true" : "false"}
              </Typography>
              <Button variant="contained" onClick={sendNotificationTest}>
                Send Test Notification
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card sx={cardSx}>
            <CardContent>
              <Typography sx={{ color: "white", fontWeight: 900, mb: 1 }}>Create API Key</Typography>
              <Stack direction="row" spacing={1}>
                <TextField
                  fullWidth
                  label="Key Name"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  sx={darkFieldSx}
                />
                <Button variant="contained" disabled={!keyName.trim()} onClick={createApiKey}>
                  Create
                </Button>
              </Stack>
              {newApiKey && (
                <Alert severity="warning" sx={{ mt: 2 }}>
                  Copy now (shown once): <b>{newApiKey}</b>
                </Alert>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Typography variant="h6" sx={{ color: "white", fontWeight: 900, mb: 1 }}>
        API Keys
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {apiKeys.map((key) => (
          <Grid item xs={12} md={4} key={key.id}>
            <Card sx={cardSx}>
              <CardContent>
                <Typography sx={{ color: "white", fontWeight: 900 }}>{key.name}</Typography>
                <Typography sx={{ color: mutedText, mt: 0.4 }}>
                  Revoked: {key.revoked ? "true" : "false"}
                </Typography>
                <Typography sx={{ color: mutedText, mt: 0.4 }}>
                  Last used: {key.last_used_at ? new Date(key.last_used_at).toLocaleString() : "Never"}
                </Typography>
                {!key.revoked && (
                  <Button size="small" color="error" variant="outlined" sx={{ mt: 1 }} onClick={() => revokeApiKey(key.id)}>
                    Revoke
                  </Button>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Typography variant="h6" sx={{ color: "white", fontWeight: 900, mb: 1 }}>
        Audit Logs
      </Typography>
      <Stack spacing={1}>
        {auditLogs.length === 0 && <Typography sx={{ color: mutedText }}>No audit logs yet.</Typography>}
        {auditLogs.map((log) => (
          <Card key={log.id} sx={cardSx}>
            <CardContent>
              <Typography sx={{ color: "white", fontWeight: 800 }}>
                {log.action} ({log.resource_type})
              </Typography>
              <Typography sx={{ color: mutedText }}>
                {new Date(log.created_at).toLocaleString()} | resource_id: {log.resource_id || "-"}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Stack>

      <Snackbar
        open={notice.open}
        autoHideDuration={4000}
        onClose={() => setNotice((prev) => ({ ...prev, open: false }))}
      >
        <Alert severity={notice.type} variant="filled" sx={{ width: "100%" }}>
          {notice.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
