import { useCallback, useEffect, useState } from "react";
import { Box, Card, CardContent, Grid, Stack, Typography } from "@mui/material";
import API from "../api";
const mutedText = "rgba(226,232,240,0.72)";
const cardSx = {
  bgcolor: "rgba(255,255,255,0.06)",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 3,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.02)",
};

export default function Costs() {
  const [summary, setSummary] = useState([]);
  const [trend, setTrend] = useState([]);
  const [recommendations, setRecommendations] = useState([]);

  const load = useCallback(async () => {
    try {
      // Costs page needs three views of the same dataset: summary, trend, and recommendations.
      const [summaryRes, trendRes, recRes] = await Promise.all([
        API.get("/costs/summary?days=30"),
        API.get("/costs/trend?days=30"),
        API.get("/costs/recommendations"),
      ]);
      setSummary(summaryRes.data || []);
      setTrend(trendRes.data || []);
      setRecommendations(recRes.data || []);
    } catch {
      setSummary([]);
      setTrend([]);
      setRecommendations([]);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  // Frontend KPIs are derived client-side from API payloads to keep the backend endpoints reusable.
  const total30d = summary.reduce((acc, item) => acc + Number(item.total_usd || 0), 0);
  const latestDay = trend.length ? Number(trend[trend.length - 1].total_usd || 0) : 0;
  const estimatedSavings = recommendations.reduce(
    (acc, item) => acc + Number(item.estimated_monthly_savings_usd || 0),
    0
  );

  return (
    <Box sx={{ color: "#f8fafc" }}>
      <Typography variant="h4" sx={{ color: "white", fontWeight: 900 }}>
        Costs
      </Typography>
      <Typography sx={{ color: mutedText, mt: 0.5, mb: 2 }}>
        30 day spend, top cost drivers, and optimization recommendations.
      </Typography>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={4}>
          <Card sx={cardSx}>
            <CardContent>
              <Typography sx={{ color: mutedText }}>Total Spend (30d)</Typography>
              <Typography sx={{ color: "white", fontWeight: 900, fontSize: 28 }}>
                ${total30d.toFixed(2)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={cardSx}>
            <CardContent>
              <Typography sx={{ color: mutedText }}>Latest Daily Spend</Typography>
              <Typography sx={{ color: "white", fontWeight: 900, fontSize: 28 }}>
                ${latestDay.toFixed(2)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={cardSx}>
            <CardContent>
              <Typography sx={{ color: mutedText }}>Est. Monthly Savings</Typography>
              <Typography sx={{ color: "white", fontWeight: 900, fontSize: 28 }}>
                ${estimatedSavings.toFixed(2)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Typography variant="h6" sx={{ color: "white", fontWeight: 800, mb: 1 }}>
        Top Services by Spend (30d)
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {summary.length === 0 && (
          <Grid item xs={12}>
            <Typography sx={{ color: mutedText }}>No cost data yet. Sync a cloud account first.</Typography>
          </Grid>
        )}
        {summary.slice(0, 12).map((item, idx) => (
          <Grid item xs={12} md={4} key={`${item.provider}-${item.service_name}-${idx}`}>
            <Card sx={cardSx}>
              <CardContent>
                <Typography sx={{ color: "white", fontWeight: 800 }}>{item.service_name}</Typography>
                <Typography sx={{ color: mutedText, mt: 0.4 }}>{item.provider}</Typography>
                <Typography sx={{ color: "white", fontWeight: 900, mt: 1 }}>
                  ${Number(item.total_usd || 0).toFixed(2)}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Typography variant="h6" sx={{ color: "white", fontWeight: 800, mb: 1 }}>
        Recommendations
      </Typography>
      <Stack spacing={1.5}>
        {recommendations.length === 0 && (
          <Typography sx={{ color: mutedText }}>No recommendations yet.</Typography>
        )}
        {recommendations.map((rec) => (
          <Card key={rec.id} sx={cardSx}>
            <CardContent>
              <Typography sx={{ color: "white", fontWeight: 900 }}>{rec.title}</Typography>
              <Typography sx={{ color: mutedText, mt: 0.6 }}>{rec.description}</Typography>
              <Typography sx={{ color: "white", mt: 1, fontWeight: 800 }}>
                Potential savings: ${Number(rec.estimated_monthly_savings_usd || 0).toFixed(2)} / month
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}
