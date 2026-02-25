import { useEffect, useMemo, useState } from "react";
import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
  AppBar,
  useMediaQuery,
} from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import DashboardRoundedIcon from "@mui/icons-material/DashboardRounded";
import SensorsRoundedIcon from "@mui/icons-material/SensorsRounded";
import HubRoundedIcon from "@mui/icons-material/HubRounded";
import QueryStatsRoundedIcon from "@mui/icons-material/QueryStatsRounded";
import AttachMoneyRoundedIcon from "@mui/icons-material/AttachMoneyRounded";
import AdminPanelSettingsRoundedIcon from "@mui/icons-material/AdminPanelSettingsRounded";
import NotificationsNoneRoundedIcon from "@mui/icons-material/NotificationsNoneRounded";
import KeyboardArrowDownRoundedIcon from "@mui/icons-material/KeyboardArrowDownRounded";
import { useTheme } from "@mui/material/styles";
import API from "../api";
import cloudScopeXLogo from "../images/CloudScopeX.png";

const drawerWidth = 284;

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: <DashboardRoundedIcon />, exact: true },
  { to: "/cloud-accounts", label: "Cloud Accounts", icon: <HubRoundedIcon /> },
  { to: "/metrics", label: "Metrics", icon: <QueryStatsRoundedIcon /> },
  { to: "/alerts", label: "Alerts", icon: <SensorsRoundedIcon /> },
  { to: "/costs", label: "Costs", icon: <AttachMoneyRoundedIcon /> },
];

function BrandMark() {
  return (
    <Stack direction="row" alignItems="center" spacing={1.25} sx={{ width: "100%" }}>
      <Box
        component="img"
        src={cloudScopeXLogo}
        alt="CloudScopeX"
        sx={{
          width: "100%",
          maxWidth: 226,
          height: "auto",
          objectFit: "contain",
          display: "block",
          filter: "drop-shadow(0 8px 18px rgba(14,165,233,0.18))",
        }}
      />
    </Stack>
  );
}

export default function AppLayout() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const navigate = useNavigate();
  const location = useLocation();
  const [orgName, setOrgName] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [alertBadgeCount, setAlertBadgeCount] = useState(0);
  const role = (localStorage.getItem("role") || "").toLowerCase();
  const userEmail = localStorage.getItem("user_email") || "";
  const userDisplayName = useMemo(() => {
    if (!userEmail) return "CloudScopeX User";
    const localPart = userEmail.split("@")[0] || "";
    if (!localPart) return userEmail;
    return localPart
      .replace(/[._-]+/g, " ")
      .split(" ")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }, [userEmail]);

  useEffect(() => {
    const loadOrg = async () => {
      try {
        const res = await API.get("/orgs/me");
        setOrgName(res.data?.name || "");
      } catch {
        setOrgName("");
      }
    };
    loadOrg();
  }, []);

  useEffect(() => {
    let mounted = true;

    const loadAlertBadge = async () => {
      try {
        // We aggregate counts from both alert pipelines so the bell reflects what users actually care about:
        // service incidents + platform/Prometheus incidents.
        const [serviceRes, platformRes] = await Promise.all([
          API.get("/alert-events"),
          API.get("/platform-alerts?limit=100"),
        ]);
        const serviceCount = (serviceRes.data || []).filter((e) => (e.status || "").toLowerCase() === "firing").length;
        const platformCount = (platformRes.data || []).filter(
          (a) => (a.status || "firing").toLowerCase() === "firing"
        ).length;
        if (mounted) {
          setAlertBadgeCount(serviceCount + platformCount);
        }
      } catch {
        if (mounted) setAlertBadgeCount(0);
      }
    };

    // Polling keeps the shell badge fresh even when the user stays on one page.
    loadAlertBadge();
    const id = setInterval(loadAlertBadge, 10000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  const pageTitle = useMemo(() => {
    // Keep top-bar titles route-driven in one place instead of duplicating labels in each page component.
    const found = NAV_ITEMS.find((item) => item.to !== "/" && location.pathname.startsWith(item.to));
    if (location.pathname === "/") return "Services Overview";
    if (found) return found.label;
    if (location.pathname === "/admin") return "Admin";
    return "CloudScopeX";
  }, [location.pathname]);

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("user_email");
    navigate("/login", { replace: true });
  };

  const closeDrawer = () => setDrawerOpen(false);
  const openDrawer = () => setDrawerOpen(true);

  const sidebar = (
    <Box
      sx={{
        height: "100%",
        color: "white",
        background:
          "radial-gradient(circle at 20% 15%, rgba(14,165,233,0.20), transparent 45%), radial-gradient(circle at 80% 70%, rgba(37,99,235,0.18), transparent 40%), linear-gradient(180deg, #081329 0%, #0b1730 50%, #091224 100%)",
      }}
    >
      <Toolbar sx={{ px: 2, py: 1.5, minHeight: "96px !important" }}>
        <BrandMark />
      </Toolbar>

      <Box sx={{ px: 1.5 }}>
        <List sx={{ gap: 0.75, display: "grid" }}>
          {NAV_ITEMS.map((item) => (
            <ListItemButton
              key={item.to}
              component={NavLink}
              to={item.to}
              end={item.exact}
              onClick={closeDrawer}
              sx={{
                borderRadius: 2.5,
                minHeight: 50,
                color: "rgba(226,232,240,0.86)",
                "&.active": {
                  color: "white",
                  bgcolor: "rgba(37, 99, 235, 0.28)",
                  border: "1px solid rgba(14,165,233,0.35)",
                  boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.04), 0 10px 22px rgba(2,6,23,0.24)",
                },
                "&:hover": {
                  bgcolor: "rgba(255,255,255,0.06)",
                },
              }}
            >
              <ListItemIcon sx={{ color: "inherit", minWidth: 38 }}>{item.icon}</ListItemIcon>
              <ListItemText
                primary={item.label}
                primaryTypographyProps={{ fontWeight: 700, letterSpacing: "-0.01em" }}
              />
            </ListItemButton>
          ))}

          {role === "admin" && (
            <ListItemButton
              component={NavLink}
              to="/admin"
              onClick={closeDrawer}
              sx={{
                borderRadius: 2.5,
                minHeight: 50,
                color: "rgba(226,232,240,0.86)",
                "&.active": {
                  color: "white",
                  bgcolor: "rgba(37, 99, 235, 0.28)",
                  border: "1px solid rgba(14,165,233,0.35)",
                },
                "&:hover": { bgcolor: "rgba(255,255,255,0.06)" },
              }}
            >
              <ListItemIcon sx={{ color: "inherit", minWidth: 38 }}>
                <AdminPanelSettingsRoundedIcon />
              </ListItemIcon>
              <ListItemText primary="Admin" primaryTypographyProps={{ fontWeight: 700 }} />
            </ListItemButton>
          )}
        </List>
      </Box>

      <Box sx={{ px: 2, mt: 3 }}>
        <Box sx={{ height: 1, bgcolor: "rgba(255,255,255,0.06)", mb: 2 }} />
        <Cardish>
          {/* Org card is mostly decorative today, but it gives us a stable home for future org switching. */}
          <Stack spacing={1.4}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontWeight: 800 }}>{orgName || "Acme Inc."}</Typography>
              <KeyboardArrowDownRoundedIcon fontSize="small" sx={{ color: "rgba(255,255,255,0.65)" }} />
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip size="small" label="AWS" sx={providerChipSx("#f59e0b")} />
              <Chip size="small" label="Azure" sx={providerChipSx("#0ea5e9")} />
              <Chip size="small" label="GCP" sx={providerChipSx("#22c55e")} />
            </Stack>
          </Stack>
        </Cardish>
      </Box>
    </Box>
  );

  return (
    <Box
      sx={{
        display: "flex",
        minHeight: "100vh",
        bgcolor: "#eff3fb",
        background:
          "radial-gradient(circle at 12% 6%, rgba(14,165,233,0.08), transparent 32%), radial-gradient(circle at 85% 14%, rgba(37,99,235,0.06), transparent 28%), #eef3fb",
      }}
    >
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          bgcolor: "rgba(238,243,251,0.82)",
          backdropFilter: "blur(12px)",
          color: "#0f172a",
          borderBottom: "1px solid rgba(15,23,42,0.06)",
          ml: isMobile ? 0 : `${drawerWidth}px`,
          width: isMobile ? "100%" : `calc(100% - ${drawerWidth}px)`,
        }}
      >
        <Toolbar sx={{ minHeight: "76px !important", px: { xs: 2, md: 3 } }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ width: "100%" }}>
            <Stack direction="row" alignItems="center" spacing={1.5}>
              {isMobile && (
                <IconButton color="inherit" onClick={openDrawer}>
                  <MenuIcon />
                </IconButton>
              )}
              <Box>
                <Typography sx={{ fontWeight: 900, fontSize: { xs: 22, md: 28 }, letterSpacing: "-0.03em" }}>
                  {pageTitle}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ mt: 0.4 }} flexWrap="wrap" useFlexGap>
                  <Chip size="small" label="Alerts" sx={topTabChip("/alerts", location.pathname)} />
                  <Chip size="small" label="Costs" sx={topTabChip("/costs", location.pathname)} />
                  <Chip size="small" label="Metrics" sx={topTabChip("/metrics", location.pathname)} />
                  <Chip size="small" label="Recommendations" sx={topTabChip("/costs", location.pathname)} />
                </Stack>
              </Box>
            </Stack>

            <Stack direction="row" spacing={1.5} alignItems="center">
              <IconButton
                sx={{
                  bgcolor: "white",
                  border: "1px solid rgba(15,23,42,0.08)",
                  "&:hover": { bgcolor: "#f8fafc" },
                }}
              >
                <Badge badgeContent={alertBadgeCount} color="error">
                  <NotificationsNoneRoundedIcon />
                </Badge>
              </IconButton>
              <Stack direction="row" spacing={1.2} alignItems="center">
                <Avatar sx={{ bgcolor: "#1d4ed8", width: 38, height: 38 }}>
                  {(userDisplayName || orgName || "C").slice(0, 1).toUpperCase()}
                </Avatar>
                {!isMobile && (
                  <Box>
                    <Typography sx={{ fontWeight: 800, color: "#0f172a" }}>{userDisplayName}</Typography>
                    <Typography sx={{ fontSize: 12, color: "#64748b" }}>
                      {userEmail || role || "member"}
                    </Typography>
                  </Box>
                )}
              </Stack>
              <Button
                variant="outlined"
                size="small"
                onClick={logout}
                sx={{
                  borderColor: "rgba(15,23,42,0.12)",
                  color: "#0f172a",
                  fontWeight: 700,
                  textTransform: "none",
                }}
              >
                Logout
              </Button>
            </Stack>
          </Stack>
        </Toolbar>
      </AppBar>

      <Drawer
        variant={isMobile ? "temporary" : "permanent"}
        open={isMobile ? drawerOpen : true}
        onClose={closeDrawer}
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          "& .MuiDrawer-paper": {
            width: drawerWidth,
            borderRight: "1px solid rgba(255,255,255,0.05)",
            bgcolor: "transparent",
            boxShadow: "none",
          },
        }}
      >
        {sidebar}
      </Drawer>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          width: isMobile ? "100%" : `calc(100% - ${drawerWidth}px)`,
          maxWidth: isMobile ? "100%" : `calc(100% - ${drawerWidth}px)`,
          pl: { xs: 2, md: 0 },
          pr: { xs: 2, md: 0 },
          pt: { xs: 2, md: 0 },
          pb: { xs: 2, md: 0 },
          // The permanent drawer already consumes layout width, so main must not apply a second left offset.
          ml: 0,
          mt: "76px",
          color: "white",
        }}
      >
        <Box
          sx={{
            width: "100%",
            maxWidth: "100%",
            display: "block",
            minHeight: { xs: `calc(100vh - 96px)`, md: `calc(100vh - 76px)` },
            borderRadius: { xs: 3, md: 0 },
            borderTopLeftRadius: { xs: 12, md: 0 },
            borderBottomLeftRadius: { xs: 12, md: 0 },
            ml: { xs: 0, md: 0 },
            p: { xs: 1.25, md: 1 },
            border: "1px solid rgba(15,23,42,0.08)",
            // Hide the left border on desktop so the canvas sits flush against the sidebar with no visible seam.
            borderLeft: { xs: "1px solid rgba(15,23,42,0.08)", md: "none" },
            boxShadow: "0 20px 42px rgba(15,23,42,0.08)",
            background:
              "radial-gradient(circle at 12% 12%, rgba(14,165,233,0.06), transparent 38%), radial-gradient(circle at 88% 10%, rgba(37,99,235,0.06), transparent 34%), linear-gradient(180deg, rgba(12,21,40,0.92), rgba(9,16,31,0.90))",
          }}
        >
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}

function providerChipSx(accent) {
  return {
    bgcolor: "rgba(255,255,255,0.06)",
    color: "rgba(255,255,255,0.92)",
    border: "1px solid rgba(255,255,255,0.08)",
    fontWeight: 700,
    "& .MuiChip-label": { px: 1.2 },
    "&::before": {
      content: '""',
      width: 6,
      height: 6,
      borderRadius: "50%",
      bgcolor: accent,
      marginLeft: "8px",
      boxShadow: `0 0 8px ${accent}`,
    },
  };
}

function topTabChip(path, currentPath) {
  const active = path !== "/" && currentPath.startsWith(path);
  return {
    height: 24,
    bgcolor: active ? "rgba(14,165,233,0.12)" : "transparent",
    color: active ? "#0369a1" : "#64748b",
    border: active ? "1px solid rgba(14,165,233,0.25)" : "1px solid rgba(15,23,42,0.06)",
    fontWeight: 700,
    "& .MuiChip-label": { px: 1.1 },
  };
}

function Cardish({ children }) {
  return (
    <Box
      sx={{
        borderRadius: 3,
        p: 1.5,
        border: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(255,255,255,0.03)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.02)",
      }}
    >
      {children}
    </Box>
  );
}
