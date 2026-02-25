import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  MenuItem,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import API from "../api";

const RESOURCE_OPTIONS = {
  AWS: [
    { value: "ec2", label: "EC2" },
    { value: "alb", label: "ALB" },
    { value: "rds", label: "RDS" },
    { value: "lambda", label: "Lambda" },
  ],
  AZURE: [{ value: "azure_vm", label: "Azure VM" }],
  GCP: [{ value: "gcp_gce", label: "GCP GCE" }],
};
const mutedText = "rgba(226,232,240,0.72)";

function MiniChart({ points, height = 120, color = "#38bdf8" }) {
  if (!points?.length) return <Typography sx={{ color: mutedText }}>No data points</Typography>;
  // SVG keeps the chart dependency-free for the MVP and is fast enough for small metric windows.
  const width = 480;
  const values = points.map((p) => Number(p.value || 0));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const polyline = points
    .map((p, i) => {
      const x = (i / Math.max(points.length - 1, 1)) * width;
      const y = height - ((Number(p.value || 0) - min) / range) * (height - 8) - 4;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <Box>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height}>
        <polyline points={polyline} fill="none" stroke={color} strokeWidth="2.5" />
      </svg>
      <Stack direction="row" justifyContent="space-between">
        <Typography sx={{ color: mutedText, fontSize: 12 }}>Min: {min.toFixed(2)}</Typography>
        <Typography sx={{ color: mutedText, fontSize: 12 }}>Max: {max.toFixed(2)}</Typography>
      </Stack>
    </Box>
  );
}

export default function Metrics() {
  const [services, setServices] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [bindings, setBindings] = useState([]);
  const [series, setSeries] = useState([]);

  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [viewProvider, setViewProvider] = useState("");

  const [formServiceId, setFormServiceId] = useState("");
  const [formAccountId, setFormAccountId] = useState("");
  const [formProvider, setFormProvider] = useState("AWS");
  const [resourceType, setResourceType] = useState("ec2");
  const [region, setRegion] = useState("us-east-1");
  const [periodSeconds, setPeriodSeconds] = useState("300");
  const [dimensionValue, setDimensionValue] = useState("");
  const [dimensionNameOverride, setDimensionNameOverride] = useState("");
  const [discoveryItems, setDiscoveryItems] = useState([]);

  const [notice, setNotice] = useState({ open: false, type: "success", message: "" });
  const openNotice = (type, message) => setNotice({ open: true, type, message });

  const filteredAccounts = useMemo(
    // Restrict the account picker to the current provider so invalid binding combos are impossible in the UI.
    () => accounts.filter((a) => a.provider === formProvider),
    [accounts, formProvider]
  );

  const loadSetup = useCallback(async () => {
    try {
      // Load services/accounts/bindings together so the form and existing bindings stay in sync.
      const [svcRes, acctRes, bindRes] = await Promise.all([
        API.get("/services"),
        API.get("/cloud-accounts"),
        API.get("/service-metrics/bindings"),
      ]);
      const svc = svcRes.data || [];
      const accts = acctRes.data || [];
      setServices(svc);
      setAccounts(accts);
      setBindings(bindRes.data || []);
      if (!selectedServiceId && svc.length) setSelectedServiceId(String(svc[0].id));
      if (!formServiceId && svc.length) setFormServiceId(String(svc[0].id));
      // Preselect the first matching account to reduce the friction for the common "bind one resource" flow.
      if (!formAccountId) {
        const first = accts.find((a) => a.provider === formProvider);
        if (first) setFormAccountId(String(first.id));
      }
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Failed to load metrics setup");
    }
  }, [selectedServiceId, formServiceId, formAccountId, formProvider]);

  const loadSeries = useCallback(
    async (serviceId, provider = viewProvider || undefined) => {
      if (!serviceId) return;
      try {
        // Provider filter is optional; the route returns all bound providers when omitted.
        const providerParam = provider ? `&provider=${provider}` : "";
        const res = await API.get(`/service-metrics/services/${serviceId}/series?hours=6${providerParam}`);
        setSeries(res.data || []);
      } catch (err) {
        setSeries([]);
        openNotice("error", err?.response?.data?.detail || "Failed to load metrics");
      }
    },
    [viewProvider]
  );

  useEffect(() => {
    // Setup data only changes when account/service/binding state changes, not on every render.
    void Promise.resolve().then(loadSetup);
  }, [loadSetup]);

  useEffect(() => {
    if (!selectedServiceId) return;
    // Load charts whenever the selected service/provider filter changes.
    void Promise.resolve().then(() => loadSeries(selectedServiceId));
  }, [selectedServiceId, viewProvider, loadSeries]);

  const discoverAwsResources = async () => {
    if (formProvider !== "AWS" || !formAccountId) return;
    try {
      // Discovery is AWS-only for now; Azure/GCP still use manual resource identifiers.
      const res = await API.get(
        `/service-metrics/aws-discovery?cloud_account_id=${formAccountId}&resource_type=${resourceType}&region=${encodeURIComponent(
          region
        )}`
      );
      setDiscoveryItems(res.data.items || []);
      openNotice("success", `Found ${(res.data.items || []).length} AWS resources`);
    } catch (err) {
      setDiscoveryItems([]);
      openNotice("error", err?.response?.data?.detail || "AWS discovery failed");
    }
  };

  const createBinding = async () => {
    try {
      // Persist the service/resource mapping first, then refresh local setup + graphs so the page stays in sync.
      await API.post("/service-metrics/bindings", {
        provider: formProvider,
        service_id: Number(formServiceId),
        cloud_account_id: Number(formAccountId),
        resource_type: resourceType,
        aws_region: region,
        dimension_value: dimensionValue.trim(),
        dimension_name: dimensionNameOverride.trim() || undefined,
        period_seconds: Number(periodSeconds),
      });
      setDimensionValue("");
      openNotice("success", "Metric binding created");
      await loadSetup();
      if (selectedServiceId) await loadSeries(selectedServiceId);
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Failed to create binding");
    }
  };

  return (
    <Box
      sx={{
        color: "#f8fafc",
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
        "& .MuiSelect-icon": { color: "rgba(226,232,240,0.8)" },
      }}
    >
      <Typography variant="h4" sx={{ color: "white", fontWeight: 900 }}>
        Metrics
      </Typography>
      <Typography sx={{ color: mutedText, mt: 0.5, mb: 2 }}>
        Bind AWS, Azure, or GCP resources to services and view provider metrics inside CloudScopeX.
      </Typography>

      <Card sx={{ bgcolor: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", mb: 2 }}>
        <CardContent>
          <Typography sx={{ color: "white", fontWeight: 900, mb: 2 }}>Create Metric Binding</Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={2}>
              <TextField
                select
                fullWidth
                label="Provider"
                value={formProvider}
                onChange={(e) => {
                  const nextProvider = e.target.value;
                  setFormProvider(nextProvider);
                  const nextOptions = RESOURCE_OPTIONS[nextProvider] || [];
                  setResourceType(nextOptions[0]?.value || "");
                  const nextAccount = accounts.find((a) => a.provider === nextProvider);
                  setFormAccountId(nextAccount ? String(nextAccount.id) : "");
                  setDiscoveryItems([]);
                }}
              >
                <MenuItem value="AWS">AWS</MenuItem>
                <MenuItem value="AZURE">AZURE</MenuItem>
                <MenuItem value="GCP">GCP</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField select fullWidth label="Service" value={formServiceId} onChange={(e) => setFormServiceId(e.target.value)}>
                {services.map((s) => (
                  <MenuItem key={s.id} value={String(s.id)}>{s.name}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField select fullWidth label={`${formProvider} Account`} value={formAccountId} onChange={(e) => setFormAccountId(e.target.value)}>
                {filteredAccounts.map((a) => (
                  <MenuItem key={a.id} value={String(a.id)}>{a.account_name}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={2}>
              <TextField select fullWidth label="Resource Type" value={resourceType} onChange={(e) => setResourceType(e.target.value)}>
                {(RESOURCE_OPTIONS[formProvider] || []).map((o) => (
                  <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={2}>
              <TextField fullWidth label="Period (sec)" value={periodSeconds} onChange={(e) => setPeriodSeconds(e.target.value)} />
            </Grid>

            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                label={formProvider === "AWS" ? "Region" : "Region/Location (optional)"}
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Resource Identifier"
                placeholder={
                  formProvider === "AWS"
                    ? "EC2 instanceId / ALB dimension / RDS identifier / Lambda function name"
                    : formProvider === "AZURE"
                      ? "Full Azure Resource ID"
                      : "GCP instance_id (for gcp_gce profile)"
                }
                value={dimensionValue}
                onChange={(e) => setDimensionValue(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                label="Dimension Name Override (optional)"
                value={dimensionNameOverride}
                onChange={(e) => setDimensionNameOverride(e.target.value)}
              />
            </Grid>

            {formProvider === "AWS" && (
              <>
                <Grid item xs={12} md={3}>
            <Button fullWidth variant="outlined" sx={{ height: "56px", color: "#e2e8f0", borderColor: "rgba(255,255,255,0.18)" }} onClick={discoverAwsResources} disabled={!formAccountId}>
                    Auto-Discover AWS
                  </Button>
                </Grid>
                <Grid item xs={12} md={9}>
                  <TextField
                    select
                    fullWidth
                    label="Discovered Resources (optional)"
                    value=""
                    onChange={(e) => setDimensionValue(e.target.value)}
                  >
                    {discoveryItems.length === 0 ? (
                      <MenuItem value="" disabled>No discovered resources yet</MenuItem>
                    ) : (
                      discoveryItems.map((item) => (
                        <MenuItem key={item.id} value={item.id}>{item.label}</MenuItem>
                      ))
                    )}
                  </TextField>
                </Grid>
              </>
            )}

            <Grid item xs={12} md={3}>
              <Button
                fullWidth
                variant="contained"
                sx={{ height: "56px", fontWeight: 800 }}
                disabled={!formServiceId || !formAccountId || !dimensionValue.trim()}
                onClick={createBinding}
              >
                Create Binding
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Card sx={{ bgcolor: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", mb: 2 }}>
        <CardContent>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ md: "center" }}>
            <Typography sx={{ color: "white", fontWeight: 900 }}>View Metrics</Typography>
            <TextField select size="small" label="Service" value={selectedServiceId} onChange={(e) => setSelectedServiceId(e.target.value)} sx={{ minWidth: 220 }}>
              {services.map((s) => (
                <MenuItem key={s.id} value={String(s.id)}>{s.name}</MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label="Provider Filter" value={viewProvider} onChange={(e) => setViewProvider(e.target.value)} sx={{ minWidth: 180 }}>
              <MenuItem value="">All</MenuItem>
              <MenuItem value="AWS">AWS</MenuItem>
              <MenuItem value="AZURE">AZURE</MenuItem>
              <MenuItem value="GCP">GCP</MenuItem>
            </TextField>
            <Button variant="outlined" sx={{ color: "#e2e8f0", borderColor: "rgba(255,255,255,0.18)" }} onClick={() => loadSeries(selectedServiceId)}>Refresh</Button>
          </Stack>
        </CardContent>
      </Card>

      <Typography variant="h6" sx={{ color: "white", fontWeight: 900, mb: 1 }}>
        Current Metric Bindings
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {bindings.length === 0 && (
          <Grid item xs={12}>
            <Typography sx={{ color: mutedText }}>No bindings yet.</Typography>
          </Grid>
        )}
        {bindings.map((b) => (
          <Grid item xs={12} md={4} key={b.id}>
            <Card sx={{ bgcolor: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <CardContent>
                <Typography sx={{ color: "white", fontWeight: 900 }}>
                  {b.provider} • {b.resource_type} • {b.dimension_value}
                </Typography>
                <Typography sx={{ color: mutedText, mt: 0.5 }}>
                  service_id={b.service_id} | region={b.aws_region}
                </Typography>
                <Typography sx={{ color: mutedText }}>
                  {b.namespace} / {b.dimension_name}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Typography variant="h6" sx={{ color: "white", fontWeight: 900, mb: 1 }}>
        Metric Graphs (Last 6 Hours)
      </Typography>
      <Grid container spacing={2}>
        {series.length === 0 && (
          <Grid item xs={12}>
            <Typography sx={{ color: mutedText }}>No metric series yet. Create a binding and refresh.</Typography>
          </Grid>
        )}
        {series.map((s) => (
          <Grid item xs={12} md={6} key={s.key}>
            <Card sx={{ bgcolor: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <CardContent>
                <Typography sx={{ color: "white", fontWeight: 900 }}>{s.label}</Typography>
                <Typography sx={{ color: mutedText, mb: 1 }}>
                  {s.statistic}{s.unit ? ` | ${s.unit}` : ""}
                </Typography>
                <MiniChart points={s.points} />
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Snackbar open={notice.open} autoHideDuration={4000} onClose={() => setNotice((prev) => ({ ...prev, open: false }))}>
        <Alert severity={notice.type} variant="filled" sx={{ width: "100%" }}>
          {notice.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
