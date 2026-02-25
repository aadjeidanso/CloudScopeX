import { useEffect, useState } from "react";
import API from "../api";
import { Box, Typography, Grid, Card, CardContent, Chip, Stack, Divider } from "@mui/material";

const chipColor = (status) => (status === "firing" ? "error" : "success");
const mutedText = "rgba(226,232,240,0.72)";
const cardSx = {
  border: "1px solid rgba(255,255,255,0.08)",
  bgcolor: "rgba(255,255,255,0.06)",
  color: "white",
  borderRadius: 3,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.02)",
};

export default function Alerts() {
  const [events, setEvents] = useState([]);
  const [platformAlerts, setPlatformAlerts] = useState([]);

  const fetchEvents = async () => {
    try {
      // CloudScopeX surfaces both app-level incidents and platform (Prometheus/Alertmanager) incidents together.
      const [eventRes, platformRes] = await Promise.all([
        API.get("/alert-events"),
        API.get("/platform-alerts?limit=50"),
      ]);
      setEvents(eventRes.data || []);
      setPlatformAlerts(platformRes.data || []);
    } catch (err) {
      console.error(
        "FETCH ALERT EVENTS ERROR:",
        err?.response?.status,
        err?.response?.data || err.message
      );
      setEvents([]);
      setPlatformAlerts([]);
    }
  };

  useEffect(() => {
    // Polling requires an immediate first fetch plus interval updates.
    // We keep this page live because alerts are one of the primary "always watching" screens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchEvents();
    const id = setInterval(fetchEvents, 5000);
    return () => clearInterval(id);
  }, []);

  return (
    <Box sx={{ color: "#f8fafc" }}>
      <Typography variant="h4" sx={{ fontWeight: 900, color: "white" }}>
        Alerts
      </Typography>
      <Typography sx={{ mt: 0.5, color: mutedText }}>
        Internal service alerts + Prometheus/Alertmanager platform alerts (refreshes every 5s)
      </Typography>

      <Typography variant="h6" sx={{ mt: 2, mb: 1, color: "white", fontWeight: 800 }}>
        Service Alert Events
      </Typography>
      <Grid container spacing={2}>
        {events.length === 0 && (
          <Grid item xs={12}>
            <Typography sx={{ color: mutedText }}>No service alert events yet.</Typography>
          </Grid>
        )}

        {events.map((e) => (
          <Grid item xs={12} md={4} key={`svc-${e.id}`}>
            <Card sx={cardSx}>
              <CardContent>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Chip label={e.status.toUpperCase()} color={chipColor(e.status)} sx={{ fontWeight: 800 }} />
                  <Typography sx={{ color: mutedText, fontSize: 13 }}>
                    {e.created_at ? new Date(e.created_at).toLocaleString() : ""}
                  </Typography>
                </Stack>

                <Typography sx={{ mt: 1, fontWeight: 800 }}>{e.message}</Typography>
                <Typography sx={{ mt: 1, color: mutedText, fontSize: 13 }}>
                  Service ID: {e.service_id} - Rule ID: {e.rule_id}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Divider sx={{ my: 3, borderColor: "rgba(255,255,255,0.08)" }} />

      <Typography variant="h6" sx={{ mb: 1, color: "white", fontWeight: 800 }}>
        Platform Alerts (Prometheus / Alertmanager)
      </Typography>
      <Grid container spacing={2}>
        {platformAlerts.length === 0 && (
          <Grid item xs={12}>
            <Typography sx={{ color: mutedText }}>No platform alerts yet.</Typography>
          </Grid>
        )}

        {platformAlerts.map((a) => (
          <Grid item xs={12} md={6} key={`platform-${a.id}`}>
            <Card sx={cardSx}>
              <CardContent>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                  <Chip
                    label={(a.status || "firing").toUpperCase()}
                    color={chipColor((a.status || "firing").toLowerCase())}
                    sx={{ fontWeight: 800 }}
                  />
                  <Chip
                    label={(a.severity || "unknown").toUpperCase()}
                    variant="outlined"
                    sx={{ color: "white", borderColor: "rgba(255,255,255,0.2)" }}
                  />
                  <Typography sx={{ color: mutedText, fontSize: 13 }}>
                    {a.created_at ? new Date(a.created_at).toLocaleString() : ""}
                  </Typography>
                </Stack>

                <Typography sx={{ mt: 1, fontWeight: 900 }}>{a.alert_name}</Typography>
                {a.summary && <Typography sx={{ mt: 0.7 }}>{a.summary}</Typography>}
                {a.description && (
                  <Typography sx={{ mt: 0.7, color: mutedText }}>{a.description}</Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}
