import axios from "axios";

const API = axios.create({
  // Frontend can point to local FastAPI or a hosted backend via Vite env override.
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:8000",
});

API.interceptors.request.use((config) => {
  // Attach bearer token centrally so page components stay focused on product logic.
  const token = localStorage.getItem("token");
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default API;
