import { useEffect, useMemo, useState } from "react";
import API from "../api";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  MenuItem,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorIcon from "@mui/icons-material/Error";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import BoltIcon from "@mui/icons-material/Bolt";
import NotificationsActiveIcon from "@mui/icons-material/NotificationsActive";
import AddRoundedIcon from "@mui/icons-material/AddRounded";

function StatusChip({ status }) {
  const s = (status || "unknown").toLowerCase();
  const isHealthy = s === "healthy";
  const isCritical = s === "critical";
  return (
    <Chip
      size="small"
      icon={isHealthy ? <CheckCircleIcon /> : isCritical ? <ErrorIcon /> : <HelpOutlineIcon />}
      label={s.toUpperCase()}
      color={isHealthy ? "success" : isCritical ? "error" : "warning"}
      sx={{ fontWeight: 800 }}
    />
  );
}

function KpiCard({ title, value, sub }) {
  return (
    <Card sx={surfaceSx}>
      <CardContent sx={{ p: 2.25 }}>
        <Typography variant="overline" sx={{ color: "#64748b", fontWeight: 700 }}>
          {title}
        </Typography>
        <Typography variant="h4" sx={{ fontWeight: 900, mt: 0.25, color: "#0f172a", letterSpacing: "-0.03em" }}>
          {value}
        </Typography>
        <Typography variant="body2" sx={{ color: "#64748b", mt: 0.4 }}>
          {sub}
        </Typography>
      </CardContent>
    </Card>
  );
}

function Section({ title, subtitle, children }) {
  return (
    <Card sx={{ ...surfaceSx, mb: 2 }}>
      <CardContent sx={{ p: 2.25 }}>
        <Typography sx={{ color: "#0f172a", fontWeight: 900, fontSize: 20 }}>{title}</Typography>
        {subtitle && (
          <Typography sx={{ color: "#64748b", mt: 0.25, mb: 1.75 }}>{subtitle}</Typography>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

function ProviderBadge({ provider }) {
  const p = (provider || "").toUpperCase();
  const color = p === "AWS" ? "#f59e0b" : p === "AZURE" ? "#0ea5e9" : p === "GCP" ? "#22c55e" : "#94a3b8";
  return (
    <Stack direction="row" spacing={0.8} alignItems="center">
      <Box
        sx={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          bgcolor: `${color}22`,
          border: `1px solid ${color}44`,
          display: "grid",
          placeItems: "center",
          color,
          fontSize: 11,
          fontWeight: 900,
        }}
      >
        {p.slice(0, 1)}
      </Box>
      <Typography sx={{ color: "#475569", fontWeight: 700 }}>{p || "N/A"}</Typography>
    </Stack>
  );
}

const surfaceSx = {
  borderRadius: 3,
  bgcolor: "rgba(255,255,255,0.88)",
  border: "1px solid rgba(15,23,42,0.06)",
  boxShadow: "0 10px 30px rgba(15,23,42,0.04)",
};

export default function Dashboard() {
  const [services, setServices] = useState(null);
  const [events, setEvents] = useState(null);
  const [rules, setRules] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [metricCardsByService, setMetricCardsByService] = useState({});

  const [serviceName, setServiceName] = useState("");
  const [serviceProvider, setServiceProvider] = useState("AWS");
  const [serviceEnvironment, setServiceEnvironment] = useState("prod");
  const [serviceTeam, setServiceTeam] = useState("");
  const [creatingService, setCreatingService] = useState(false);

  const [thresholdMinutes, setThresholdMinutes] = useState("5");
  const [severity, setSeverity] = useState("warning");

  const [providerFilter, setProviderFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [notice, setNotice] = useState({ open: false, type: "success", message: "" });

  const openNotice = (type, message) => setNotice({ open: true, type, message });

  const fetchAll = async () => {
    try {
      // Pull the core dashboard datasets together so the page refreshes as one coherent snapshot.
      const [svcRes, evtRes, ruleRes] = await Promise.all([
        API.get("/services"),
        API.get("/alert-events"),
        API.get("/alerts"),
      ]);

      // Metrics and cost recommendations are optional enrichments.
      // If one provider path fails, we still render the rest of the dashboard.
      let metricCards = {};
      let recs = [];
      try {
        const [metricRes, recRes] = await Promise.all([
          API.get("/service-metrics/dashboard-cards?hours=1"),
          API.get("/costs/recommendations"),
        ]);
        metricCards = metricRes.data || {};
        recs = recRes.data || [];
      } catch {
        metricCards = {};
        recs = [];
      }

      setServices(svcRes.data || []);
      setEvents(evtRes.data || []);
      setRules(ruleRes.data || []);
      setMetricCardsByService(metricCards);
      setRecommendations(recs);
    } catch (err) {
      if (err?.response?.status === 401) {
        localStorage.removeItem("token");
        localStorage.removeItem("role");
        window.location.href = "/login";
        return;
      }
      setServices([]);
      setEvents([]);
      setRules([]);
      setMetricCardsByService({});
      setRecommendations([]);
      openNotice("error", err?.response?.data?.detail || "Could not load dashboard data");
    }
  };

  useEffect(() => {
    fetchAll();
    // Short polling keeps the dashboard useful during demos without manual refreshes.
    const id = setInterval(fetchAll, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createService = async () => {
    if (!serviceName.trim()) return;
    setCreatingService(true);
    try {
      await API.post("/services", {
        name: serviceName.trim(),
        provider: serviceProvider,
        environment: serviceEnvironment,
        team: serviceTeam.trim() || null,
      });
      setServiceName("");
      setServiceTeam("");
      openNotice("success", "Service created");
      await fetchAll();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Failed to create service");
    } finally {
      setCreatingService(false);
    }
  };

  const sendHeartbeat = async (serviceId) => {
    try {
      await API.post(`/services/${serviceId}/heartbeat`);
      openNotice("success", "Heartbeat received");
      await fetchAll();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Failed to send heartbeat");
    }
  };

  const createRule = async (serviceId, serviceNameValue) => {
    const minutes = Number.parseInt(thresholdMinutes, 10);
    if (!Number.isInteger(minutes) || minutes < 1) {
      openNotice("error", "Threshold minutes must be 1 or greater");
      return;
    }
    try {
      // Default to one heartbeat rule per service as a quick path for first-time users.
      await API.post("/alerts", {
        service_id: serviceId,
        name: `${serviceNameValue} heartbeat`,
        threshold_minutes: minutes,
        severity,
        enabled: true,
      });
      openNotice("success", "Alert rule created");
      await fetchAll();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Failed to create alert rule");
    }
  };

  const kpis = useMemo(() => {
    // Derived KPI counts are computed client-side to avoid another dashboard-only API.
    const list = services || [];
    const total = list.length;
    const healthy = list.filter((s) => (s.status || "").toLowerCase() === "healthy").length;
    const critical = list.filter((s) => (s.status || "").toLowerCase() === "critical").length;
    const unknown = total - healthy - critical;
    const firing = (events || []).filter((e) => e.status === "firing").length;
    return { total, healthy, critical, unknown, firing };
  }, [services, events]);

  const ruleCountByService = useMemo(() => {
    const map = new Map();
    (rules || []).forEach((r) => map.set(r.service_id, (map.get(r.service_id) || 0) + 1));
    return map;
  }, [rules]);

  const filteredServices = useMemo(() => {
    // Keep filtering client-side so the dashboard reacts instantly while polling refreshes in the background.
    const list = services || [];
    return list.filter((svc) => {
      const providerOk =
        providerFilter === "ALL" || (svc.provider || "").toUpperCase() === providerFilter.toUpperCase();
      const statusOk =
        statusFilter === "ALL" || (svc.status || "").toUpperCase() === statusFilter.toUpperCase();
      return providerOk && statusOk;
    });
  }, [services, providerFilter, statusFilter]);

  const activeEvents = useMemo(() => (events || []).filter((e) => e.status === "firing").slice(0, 6), [events]);
  const recentEvents = useMemo(() => (events || []).slice(0, 6), [events]);
  const isLoading = services === null || events === null || rules === null;

  return (
    <Box>
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={3}>
          <KpiCard title="Services" value={isLoading ? "..." : kpis.total} sub="Tracked in your org" />
        </Grid>
        <Grid item xs={12} md={3}>
          <KpiCard title="Healthy" value={isLoading ? "..." : kpis.healthy} sub="Currently stable" />
        </Grid>
        <Grid item xs={12} md={3}>
          <KpiCard title="Critical" value={isLoading ? "..." : kpis.critical} sub="Requires action" />
        </Grid>
        <Grid item xs={12} md={3}>
          <KpiCard title="Firing Alerts" value={isLoading ? "..." : kpis.firing} sub="Active incidents" />
        </Grid>
      </Grid>

      <Section title="Service Controls" subtitle="Create services, configure defaults, and filter the overview.">
        <Grid container spacing={2}>
          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              label="Service Name"
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
            />
          </Grid>
          <Grid item xs={12} md={2}>
            <TextField select fullWidth label="Provider" value={serviceProvider} onChange={(e) => setServiceProvider(e.target.value)}>
              <MenuItem value="AWS">AWS</MenuItem>
              <MenuItem value="AZURE">AZURE</MenuItem>
              <MenuItem value="GCP">GCP</MenuItem>
            </TextField>
          </Grid>
          <Grid item xs={12} md={2}>
            <TextField
              fullWidth
              label="Environment"
              value={serviceEnvironment}
              onChange={(e) => setServiceEnvironment(e.target.value)}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <TextField fullWidth label="Team (Optional)" value={serviceTeam} onChange={(e) => setServiceTeam(e.target.value)} />
          </Grid>
          <Grid item xs={12} md={2}>
            <Button
              fullWidth
              variant="contained"
              startIcon={<AddRoundedIcon />}
              disabled={!serviceName.trim() || creatingService}
              onClick={createService}
              sx={{
                height: "56px",
                fontWeight: 800,
                borderRadius: 2.5,
                textTransform: "none",
                background: "linear-gradient(135deg, #2563eb, #0ea5e9)",
              }}
            >
              {creatingService ? "Creating..." : "Add Service"}
            </Button>
          </Grid>

          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              label="Rule Threshold (minutes)"
              value={thresholdMinutes}
              onChange={(e) => setThresholdMinutes(e.target.value)}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <TextField fullWidth label="Rule Severity" value={severity} onChange={(e) => setSeverity(e.target.value)} />
          </Grid>
          <Grid item xs={12} md={3}>
            <TextField select fullWidth label="Filter Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <MenuItem value="ALL">All Statuses</MenuItem>
              <MenuItem value="HEALTHY">Healthy</MenuItem>
              <MenuItem value="CRITICAL">Critical</MenuItem>
              <MenuItem value="UNKNOWN">Unknown</MenuItem>
            </TextField>
          </Grid>
          <Grid item xs={12} md={3}>
            <TextField select fullWidth label="Cloud Provider" value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}>
              <MenuItem value="ALL">All Providers</MenuItem>
              <MenuItem value="AWS">AWS</MenuItem>
              <MenuItem value="AZURE">AZURE</MenuItem>
              <MenuItem value="GCP">GCP</MenuItem>
            </TextField>
          </Grid>
        </Grid>
      </Section>

      <Grid container spacing={2}>
        <Grid item xs={12} lg={8}>
          <Card sx={{ ...surfaceSx, mb: 2 }}>
            <CardContent sx={{ p: 2.25 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                <Typography sx={{ color: "#0f172a", fontWeight: 900, fontSize: 22 }}>Services Overview</Typography>
                <Chip
                  size="small"
                  label={`${filteredServices.length} shown`}
                  sx={{ bgcolor: "rgba(37,99,235,0.08)", color: "#1d4ed8", fontWeight: 800 }}
                />
              </Stack>

              <Grid container spacing={2}>
                {isLoading &&
                  Array.from({ length: 6 }).map((_, i) => (
                    <Grid item xs={12} md={6} key={i}>
                      <Card sx={{ borderRadius: 3, border: "1px solid rgba(15,23,42,0.06)" }}>
                        <CardContent>
                          <Skeleton variant="text" width="55%" />
                          <Skeleton variant="text" width="40%" />
                          <Skeleton variant="rounded" height={26} sx={{ mt: 1 }} />
                        </CardContent>
                      </Card>
                    </Grid>
                  ))}

                {!isLoading &&
                  filteredServices.map((svc) => {
                    const serviceMetricCards = metricCardsByService?.[String(svc.id)] || [];
                    const utilizationRatio = Math.min((serviceMetricCards.length / 4) * 100, 100);

                    return (
                      <Grid item xs={12} md={6} key={svc.id}>
                        <Card
                          sx={{
                            borderRadius: 3,
                            border: "1px solid rgba(15,23,42,0.06)",
                            boxShadow: "0 8px 24px rgba(15,23,42,0.04)",
                          }}
                        >
                          <CardContent sx={{ p: 2 }}>
                            <Stack direction="row" alignItems="flex-start" justifyContent="space-between">
                              <Stack spacing={1}>
                                <Typography sx={{ fontWeight: 900, fontSize: 20, color: "#0f172a", letterSpacing: "-0.02em" }}>
                                  {svc.name}
                                </Typography>
                                <ProviderBadge provider={svc.provider} />
                              </Stack>
                              <StatusChip status={svc.status} />
                            </Stack>

                            <Stack direction="row" spacing={1.5} sx={{ mt: 1.4 }} alignItems="center" flexWrap="wrap" useFlexGap>
                              <Chip
                                size="small"
                                label={`Env: ${svc.environment}`}
                                sx={{ bgcolor: "#f1f5f9", color: "#475569", fontWeight: 700 }}
                              />
                              <Chip
                                size="small"
                                label={`${ruleCountByService.get(svc.id) || 0} rules`}
                                sx={{ bgcolor: "#eef2ff", color: "#4338ca", fontWeight: 700 }}
                              />
                            </Stack>

                            <Typography sx={{ color: "#64748b", mt: 1.3, fontSize: 13 }}>
                              Last heartbeat: {svc.last_seen_at ? new Date(svc.last_seen_at).toLocaleString() : "Never"}
                            </Typography>

                            {serviceMetricCards.length > 0 && (
                              <Box sx={{ mt: 1.5 }}>
                                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.6 }}>
                                  <Typography sx={{ color: "#64748b", fontSize: 12, fontWeight: 700 }}>
                                    Live Metrics Coverage
                                  </Typography>
                                  <Typography sx={{ color: "#0f172a", fontSize: 12, fontWeight: 800 }}>
                                    {serviceMetricCards.length} signals
                                  </Typography>
                                </Stack>
                                <LinearProgress
                                  variant="determinate"
                                  value={utilizationRatio}
                                  sx={{
                                    height: 8,
                                    borderRadius: 99,
                                    bgcolor: "#e2e8f0",
                                    "& .MuiLinearProgress-bar": {
                                      borderRadius: 99,
                                      background: "linear-gradient(90deg, #60a5fa, #0ea5e9)",
                                    },
                                  }}
                                />
                                <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                                  {serviceMetricCards.map((m) => (
                                    <Chip
                                      key={m.key}
                                      size="small"
                                      variant="outlined"
                                      label={`${m.label.split(" (")[0]}: ${
                                        typeof m.latest === "number" ? m.latest.toFixed(2) : "n/a"
                                      }${m.unit ? ` ${m.unit}` : ""}`}
                                      sx={{
                                        borderColor: "rgba(14,165,233,0.18)",
                                        bgcolor: "rgba(14,165,233,0.03)",
                                        color: "#0f172a",
                                      }}
                                    />
                                  ))}
                                </Stack>
                              </Box>
                            )}

                            <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                              <Button
                                size="small"
                                variant="contained"
                                startIcon={<BoltIcon />}
                                onClick={() => sendHeartbeat(svc.id)}
                                sx={{ textTransform: "none", fontWeight: 800, borderRadius: 2 }}
                              >
                                Heartbeat
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="warning"
                                startIcon={<NotificationsActiveIcon />}
                                onClick={() => createRule(svc.id, svc.name)}
                                sx={{ textTransform: "none", fontWeight: 700, borderRadius: 2 }}
                              >
                                Create Rule
                              </Button>
                            </Stack>
                          </CardContent>
                        </Card>
                      </Grid>
                    );
                  })}
              </Grid>
            </CardContent>
          </Card>

          <Card sx={surfaceSx}>
            <CardContent sx={{ p: 2.25 }}>
              <Typography sx={{ color: "#0f172a", fontWeight: 900, fontSize: 20, mb: 1.5 }}>
                Recent Service Alerts
              </Typography>
              <Stack spacing={1.2}>
                {!isLoading && recentEvents.length === 0 && (
                  <Typography sx={{ color: "#64748b" }}>No alert events yet.</Typography>
                )}
                {!isLoading &&
                  recentEvents.map((e) => (
                    <Box
                      key={e.id}
                      sx={{
                        border: "1px solid rgba(15,23,42,0.06)",
                        borderRadius: 2.5,
                        p: 1.5,
                        bgcolor: "#fff",
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Chip
                            size="small"
                            label={e.status.toUpperCase()}
                            color={e.status === "firing" ? "error" : "success"}
                            sx={{ fontWeight: 800 }}
                          />
                          <Typography sx={{ color: "#0f172a", fontWeight: 700 }}>{e.message}</Typography>
                        </Stack>
                        <Typography sx={{ color: "#64748b", fontSize: 12 }}>
                          {e.created_at ? new Date(e.created_at).toLocaleString() : ""}
                        </Typography>
                      </Stack>
                    </Box>
                  ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} lg={4}>
          <Card sx={{ ...surfaceSx, mb: 2 }}>
            <CardContent sx={{ p: 2.25 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography sx={{ color: "#0f172a", fontWeight: 900, fontSize: 20 }}>Active Alerts</Typography>
                <Typography sx={{ color: "#64748b", fontSize: 12 }}>{activeEvents.length} active</Typography>
              </Stack>
              <Divider sx={{ mb: 1.25 }} />
              <Stack spacing={1.25}>
                {activeEvents.length === 0 && (
                  <Typography sx={{ color: "#64748b" }}>No active service incidents.</Typography>
                )}
                {activeEvents.map((e) => (
                  <Box key={e.id} sx={{ borderRadius: 2, p: 1.25, bgcolor: "#fff5f5", border: "1px solid #fee2e2" }}>
                    <Typography sx={{ color: "#991b1b", fontWeight: 800 }}>{e.message}</Typography>
                    <Typography sx={{ color: "#b91c1c", fontSize: 12, mt: 0.3 }}>
                      {e.created_at ? new Date(e.created_at).toLocaleString() : ""}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </CardContent>
          </Card>

          <Card sx={surfaceSx}>
            <CardContent sx={{ p: 2.25 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography sx={{ color: "#0f172a", fontWeight: 900, fontSize: 20 }}>
                  Cost Recommendations
                </Typography>
                <Typography sx={{ color: "#64748b", fontSize: 12 }}>{recommendations.length} items</Typography>
              </Stack>
              <Divider sx={{ mb: 1.25 }} />
              <Stack spacing={1.25}>
                {recommendations.slice(0, 4).map((rec) => (
                  <Box
                    key={rec.id}
                    sx={{
                      borderRadius: 2,
                      p: 1.25,
                      bgcolor: "#fff",
                      border: "1px solid rgba(15,23,42,0.06)",
                    }}
                  >
                    <Typography sx={{ color: "#0f172a", fontWeight: 800 }}>{rec.title}</Typography>
                    <Typography sx={{ color: "#64748b", fontSize: 13, mt: 0.4 }}>
                      {rec.description}
                    </Typography>
                    <Typography sx={{ color: "#059669", fontWeight: 800, fontSize: 13, mt: 0.6 }}>
                      Save ~${Number(rec.estimated_monthly_savings_usd || 0).toFixed(2)}/month
                    </Typography>
                  </Box>
                ))}
                {recommendations.length === 0 && (
                  <Typography sx={{ color: "#64748b" }}>No recommendations yet. Sync cloud costs first.</Typography>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Snackbar
        open={notice.open}
        autoHideDuration={3000}
        onClose={() => setNotice((prev) => ({ ...prev, open: false }))}
      >
        <Alert severity={notice.type} variant="filled" sx={{ width: "100%" }}>
          {notice.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
