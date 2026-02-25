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

const PROVIDERS = ["AWS", "AZURE", "GCP"];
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
  "& .MuiSelect-icon": { color: "rgba(226,232,240,0.8)" },
  "& .MuiInputBase-input::placeholder": { color: "rgba(226,232,240,0.5)", opacity: 1 },
};

export default function CloudAccounts() {
  const [accounts, setAccounts] = useState([]);
  const [provider, setProvider] = useState("AWS");
  const [accountName, setAccountName] = useState("");
  const [accountIdentifier, setAccountIdentifier] = useState("");

  const [awsAccessKeyId, setAwsAccessKeyId] = useState("");
  const [awsSecretAccessKey, setAwsSecretAccessKey] = useState("");
  const [awsSessionToken, setAwsSessionToken] = useState("");
  const [awsRegion, setAwsRegion] = useState("us-east-1");

  const [azureTenantId, setAzureTenantId] = useState("");
  const [azureClientId, setAzureClientId] = useState("");
  const [azureClientSecret, setAzureClientSecret] = useState("");

  const [gcpBillingExportTable, setGcpBillingExportTable] = useState("");
  const [gcpBillingProjectId, setGcpBillingProjectId] = useState("");
  const [gcpServiceAccountJson, setGcpServiceAccountJson] = useState("{}");

  const [advancedConfigJson, setAdvancedConfigJson] = useState("{}");
  const [notice, setNotice] = useState({ open: false, type: "success", message: "" });

  const openNotice = (type, message) => setNotice({ open: true, type, message });

  const load = useCallback(async () => {
    try {
      // This page is both an onboarding form and a linked-account inventory, so we refresh after mutations.
      const res = await API.get("/cloud-accounts");
      setAccounts(res.data || []);
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Could not load cloud accounts");
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const providerHint = useMemo(() => {
    // Provider-specific hints reduce ID mixups (subscription ID vs project ID vs account ID).
    if (provider === "AWS") return "AWS Account ID (12 digits)";
    if (provider === "AZURE") return "Azure Subscription ID";
    return "GCP Project ID";
  }, [provider]);

  const buildPayload = () => {
    // Keep the form UX provider-specific, then normalize into one API payload shape here.
    let configJson = {};
    try {
      configJson = JSON.parse(advancedConfigJson || "{}");
    } catch {
      throw new Error("Advanced Config JSON is invalid");
    }

    let credentialsJson = {};
    if (provider === "AWS") {
      credentialsJson = {
        aws_access_key_id: awsAccessKeyId || undefined,
        aws_secret_access_key: awsSecretAccessKey || undefined,
        aws_session_token: awsSessionToken || undefined,
        aws_region: awsRegion || undefined,
      };
    } else if (provider === "AZURE") {
      credentialsJson = {
        tenant_id: azureTenantId || undefined,
        client_id: azureClientId || undefined,
        client_secret: azureClientSecret || undefined,
      };
    } else if (provider === "GCP") {
      let serviceAccount = undefined;
      if (gcpServiceAccountJson.trim()) {
        try {
          serviceAccount = JSON.parse(gcpServiceAccountJson);
        } catch {
          throw new Error("GCP Service Account JSON is invalid");
        }
      }

      configJson = {
        ...configJson,
        billing_export_table: gcpBillingExportTable || configJson.billing_export_table,
        billing_project_id: gcpBillingProjectId || configJson.billing_project_id,
      };
      credentialsJson = {
        service_account_json: serviceAccount,
      };
    }

    // Remove empty keys so we don't persist misleading blank values.
    const cleanedCreds = Object.fromEntries(
      Object.entries(credentialsJson).filter(([, v]) => v !== undefined && v !== "")
    );
    const cleanedConfig = Object.fromEntries(
      Object.entries(configJson).filter(([, v]) => v !== undefined && v !== "")
    );

    return {
      provider,
      account_name: accountName.trim(),
      account_identifier: accountIdentifier.trim(),
      config_json: cleanedConfig,
      credentials_json: cleanedCreds,
    };
  };

  const createAccount = async () => {
    try {
      const payload = buildPayload();
      await API.post("/cloud-accounts", payload);
      openNotice("success", "Cloud account linked");
      setAccountName("");
      setAccountIdentifier("");
      setAdvancedConfigJson("{}");
      await load();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || err.message || "Failed to link cloud account");
    }
  };

  const syncCosts = async (id) => {
    try {
      // Manual sync is useful during demos/testing since provider billing data is delayed and async workers run on cadence.
      const res = await API.post(`/cloud-accounts/${id}/sync-costs?days=30`);
      openNotice(
        "success",
        `Synced ${res.data.inserted_cost_rows} cost rows and ${res.data.recommendations_created} recommendations`
      );
      await load();
    } catch (err) {
      openNotice("error", err?.response?.data?.detail || "Cost sync failed");
    }
  };

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "100%",
        m: 0,
        p: 0,
        display: "block",
        color: "#f8fafc",
      }}
    >
      <Typography variant="h4" sx={{ color: "white", fontWeight: 900 }}>
        Cloud Accounts
      </Typography>
      <Typography sx={{ color: mutedText, mt: 0.5, mb: 2 }}>
        Link AWS, Azure, and GCP accounts for cost ingestion. Credentials are encrypted before storage.
      </Typography>

      <Card
        sx={{
          width: "100%",
          maxWidth: "100%",
          ml: 0,
          mr: 0,
          ...cardSx,
          mb: 2,
        }}
      >
        <CardContent>
          <Typography sx={{ color: "white", fontWeight: 800, mb: 2 }}>Link Cloud Account</Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={2}>
              <TextField
                select
                fullWidth
                label="Provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                sx={darkFieldSx}
              >
                {PROVIDERS.map((p) => (
                  <MenuItem key={p} value={p}>
                    {p}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                label="Account Name"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                sx={darkFieldSx}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                label="Account Identifier"
                value={accountIdentifier}
                onChange={(e) => setAccountIdentifier(e.target.value)}
                placeholder={providerHint}
                sx={darkFieldSx}
              />
            </Grid>
            <Grid item xs={12} md={2}>
              <Button
                variant="contained"
                fullWidth
                sx={{ height: "56px", fontWeight: 800 }}
                disabled={!accountName.trim() || !accountIdentifier.trim()}
                onClick={createAccount}
              >
                Link
              </Button>
            </Grid>
          </Grid>

          {provider === "AWS" && (
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              <Grid item xs={12} md={3}>
                <TextField
                  fullWidth
                  label="AWS Access Key ID"
                  value={awsAccessKeyId}
                  onChange={(e) => setAwsAccessKeyId(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
              <Grid item xs={12} md={3}>
                <TextField
                  fullWidth
                  type="password"
                  label="AWS Secret Access Key"
                  value={awsSecretAccessKey}
                  onChange={(e) => setAwsSecretAccessKey(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
              <Grid item xs={12} md={3}>
                <TextField
                  fullWidth
                  label="AWS Session Token (Optional)"
                  value={awsSessionToken}
                  onChange={(e) => setAwsSessionToken(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
              <Grid item xs={12} md={3}>
                <TextField
                  fullWidth
                  label="AWS Region"
                  value={awsRegion}
                  onChange={(e) => setAwsRegion(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
            </Grid>
          )}

          {provider === "AZURE" && (
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              <Grid item xs={12} md={4}>
                <TextField
                  fullWidth
                  label="Tenant ID"
                  value={azureTenantId}
                  onChange={(e) => setAzureTenantId(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
              <Grid item xs={12} md={4}>
                <TextField
                  fullWidth
                  label="Client ID"
                  value={azureClientId}
                  onChange={(e) => setAzureClientId(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
              <Grid item xs={12} md={4}>
                <TextField
                  fullWidth
                  type="password"
                  label="Client Secret"
                  value={azureClientSecret}
                  onChange={(e) => setAzureClientSecret(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
            </Grid>
          )}

          {provider === "GCP" && (
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Billing Export Table"
                  value={gcpBillingExportTable}
                  onChange={(e) => setGcpBillingExportTable(e.target.value)}
                  placeholder="project.dataset.gcp_billing_export_v1_*"
                  sx={darkFieldSx}
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Billing Project ID (Optional)"
                  value={gcpBillingProjectId}
                  onChange={(e) => setGcpBillingProjectId(e.target.value)}
                  sx={{ input: { color: "white" } }}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  multiline
                  minRows={4}
                  label="Service Account JSON (Encrypted)"
                  value={gcpServiceAccountJson}
                  onChange={(e) => setGcpServiceAccountJson(e.target.value)}
                  sx={darkFieldSx}
                />
              </Grid>
            </Grid>
          )}

          <Typography sx={{ color: mutedText, mt: 2, mb: 1 }}>
            Advanced Config JSON (optional overrides)
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={3}
            label="Advanced Config JSON"
            value={advancedConfigJson}
            onChange={(e) => setAdvancedConfigJson(e.target.value)}
            sx={darkFieldSx}
          />
        </CardContent>
      </Card>

      <Grid container spacing={2} sx={{ width: "100%", m: 0 }}>
        {accounts.length === 0 && (
          <Grid item xs={12}>
            <Typography sx={{ color: mutedText }}>No cloud accounts linked yet.</Typography>
          </Grid>
        )}

        {accounts.map((a) => (
          <Grid item xs={12} md={4} key={a.id}>
            <Card
              sx={{
                ...cardSx,
                color: "white",
              }}
            >
              <CardContent>
                <Typography sx={{ fontWeight: 900 }}>{a.account_name}</Typography>
                <Typography sx={{ color: mutedText, mt: 0.5 }}>
                  {a.provider} - {a.account_identifier}
                </Typography>
                <Typography sx={{ color: mutedText, mt: 0.5 }}>
                  Last sync: {a.last_synced_at ? new Date(a.last_synced_at).toLocaleString() : "Never"}
                </Typography>

                <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                  <Button variant="contained" size="small" onClick={() => syncCosts(a.id)}>
                    Sync 30d Costs
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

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
