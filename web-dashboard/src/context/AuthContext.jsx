import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, clearSession, getStoredUser, storeSession } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = localStorage.getItem("dpcris_access_token");
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const { user: me } = await api.get("/auth/me");
        if (!cancelled) {
          setUser(me);
          localStorage.setItem("dpcris_user", JSON.stringify(me));
        }
      } catch {
        if (!cancelled) {
          clearSession();
          setUser(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Returns { ok:true } or { mfaRequired:true, userId, devCode } for the simulated MFA step. */
  const login = useCallback(async (email, password) => {
    const data = await api.post("/auth/login", { email, password });
    if (data.mfaRequired) {
      return { mfaRequired: true, userId: data.userId, devCode: data.devCode, expiresAt: data.expiresAt };
    }
    storeSession(data);
    setUser(data.user);
    return { ok: true };
  }, []);

  const verifyMfa = useCallback(async (userId, code) => {
    const data = await api.post("/auth/mfa/verify", { userId, code });
    storeSession(data);
    setUser(data.user);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout", {});
    } catch {
      /* session is cleared locally regardless */
    }
    clearSession();
    setUser(null);
  }, []);

  const hasRole = useCallback(
    (...roles) => Boolean(user && roles.includes(user.role)),
    [user]
  );

  const value = useMemo(
    () => ({ user, loading, login, verifyMfa, logout, hasRole }),
    [user, loading, login, verifyMfa, logout, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
