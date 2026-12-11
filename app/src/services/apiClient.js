import axios from "axios";

const rawServer = (import.meta.env.VITE_SERVER || "").replace(/\/+$/, "");
const API_BASE = rawServer ? `${rawServer}/api/app` : "/api/app";

const TOKEN_KEY = "zetto_app_token";
const REFRESH_KEY = "zetto_app_refresh_token";
const USER_KEY = "zetto_app_user";

const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  withCredentials: true,
});

const NO_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/verify-otp",
  "/auth/resend-otp",
  "/auth/refresh-token",
  "/auth/forgot-password",
  "/auth/reset-password",
];

const isNoRefreshRequest = (url = "") =>
  NO_REFRESH_PATHS.some((path) => url.includes(path));

apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token && token !== "undefined") {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let failedQueue = [];

const resolveQueue = (err, token = null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (err) reject(err);
    else resolve(token);
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isNoRefreshRequest(originalRequest.url)
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          originalRequest._retry = true;
          return apiClient(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = localStorage.getItem(REFRESH_KEY);
        if (!refreshToken) {
          throw new Error("Missing refresh token");
        }

        const { data } = await axios.post(
          `${API_BASE}/auth/refresh-token`,
          { refreshToken },
          { timeout: 15000, withCredentials: true }
        );

        if (!data?.token) {
          throw new Error("Refresh response missing token");
        }

        localStorage.setItem(TOKEN_KEY, data.token);
        if (data.refreshToken) {
          localStorage.setItem(REFRESH_KEY, data.refreshToken);
        }

        apiClient.defaults.headers.common.Authorization = `Bearer ${data.token}`;
        resolveQueue(null, data.token);

        originalRequest.headers.Authorization = `Bearer ${data.token}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        resolveQueue(refreshError, null);
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(REFRESH_KEY);
        localStorage.removeItem(USER_KEY);
        window.dispatchEvent(new CustomEvent("app:auth:logout"));
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export const getApiErrorMessage = (err, fallback = "Something went wrong. Please try again.") => {
  const status = err?.response?.status;
  const serverMessage = err?.response?.data?.message;
  if (serverMessage) return serverMessage;
  if (status === 429) return "Too many requests. Please wait a minute and try again.";
  if (!err?.response) return "Unable to reach the server. Please check your connection.";
  return fallback;
};

export const SERVER_BASE = rawServer;

export const STORAGE_KEYS = {
  TOKEN_KEY,
  REFRESH_KEY,
  USER_KEY,
};

export default apiClient;
