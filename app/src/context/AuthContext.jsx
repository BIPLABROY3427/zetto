import { createContext, useCallback, useContext, useEffect, useState } from "react";
import apiClient, { STORAGE_KEYS } from "../services/apiClient";

const AuthContext = createContext(null);

const { TOKEN_KEY, REFRESH_KEY, USER_KEY } = STORAGE_KEYS;

const normalizeUser = (raw) => {
  if (!raw) return null;
  return {
    id: raw.id || raw._id || "",
    name: raw.name || raw.fullName || "",
    email: raw.email || "",
    mobile: raw.mobile || raw.phoneNumber || "",
    role: raw.role || "user",
    avatarUrl: raw.avatarUrl || "",
    balance: Number(raw.balance ?? raw.walletBalance ?? 0),
  };
};

const clearAuthStorage = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
  delete apiClient.defaults.headers.common.Authorization;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const token = localStorage.getItem(TOKEN_KEY);
      const cached = localStorage.getItem(USER_KEY);
      if (token && cached) {
        return normalizeUser(JSON.parse(cached));
      }
    } catch {
      clearAuthStorage();
    }
    return null;
  });

  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  useEffect(() => {
    let active = true;

    const verifySession = async () => {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) {
        if (active) setLoading(false);
        return;
      }

      try {
        const { data } = await apiClient.get("/profile");
        if (active && data?.data) {
          const fresh = normalizeUser(data.data);
          setUser(fresh);
          localStorage.setItem(USER_KEY, JSON.stringify(fresh));
        }
      } catch (err) {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          clearAuthStorage();
          if (active) setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    verifySession();

    const handleForcedLogout = () => {
      clearAuthStorage();
      setUser(null);
    };

    window.addEventListener("app:auth:logout", handleForcedLogout);
    return () => {
      active = false;
      window.removeEventListener("app:auth:logout", handleForcedLogout);
    };
  }, []);

  const login = useCallback((userData, token, refreshToken) => {
    const normalized = normalizeUser(userData);
    setUser(normalized);
    localStorage.setItem(USER_KEY, JSON.stringify(normalized));
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    }
    if (refreshToken) {
      localStorage.setItem(REFRESH_KEY, refreshToken);
    }
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    try {
      if (localStorage.getItem(TOKEN_KEY)) {
        await apiClient.post("/auth/logout", { refreshToken });
      }
    } catch {
      // Clear local session regardless of server/network response
    } finally {
      clearAuthStorage();
      setUser(null);
    }
  }, []);

  const updateUser = useCallback((patch) => {
    setUser((prev) => {
      if (!prev) return prev;
      const merged = normalizeUser({ ...prev, ...patch });
      localStorage.setItem(USER_KEY, JSON.stringify(merged));
      return merged;
    });
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
