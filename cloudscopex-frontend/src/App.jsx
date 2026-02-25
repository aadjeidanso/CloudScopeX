import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Alerts from "./pages/Alerts";
import CloudAccounts from "./pages/CloudAccounts";
import Costs from "./pages/Costs";
import Admin from "./pages/Admin";
import Metrics from "./pages/Metrics";
import AppLayout from "./layout/AppLayout";
import "./App.css";

function RequireAuth({ children }) {
  // Frontend guard is only UX protection; backend authorization remains the real security boundary.
  const token = localStorage.getItem("token");
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Auth is intentionally separate from the app shell layout. */}
        <Route path="/login" element={<Login />} />

        <Route
          path="/"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="alerts" element={<Alerts />} />
          <Route path="cloud-accounts" element={<CloudAccounts />} />
          <Route path="metrics" element={<Metrics />} />
          <Route path="costs" element={<Costs />} />
          <Route path="admin" element={<Admin />} />
        </Route>

        {/* Default unknown routes back into the authenticated dashboard flow. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
