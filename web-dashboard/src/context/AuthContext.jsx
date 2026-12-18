import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, clearSession, getStoredUser, storeSession } from "../services/api";
import { hasPermission } from "../utils/permissions";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Consumer portal (/consumer/*) is public + uses its own session storage;
      // never validate (or expire-redirect) a Command Centre session from there.
      if (window.location.pathname.startsWith("/consumer")) {
        if (!cancelled) setLoading(false);
        return;
      }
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
    const data = await api.post("/auth/login", { email, password, audience: "web" });
    if (data.mfaRequired) {
      return { mfaRequired: true, userId: data.userId, devCode: data.devCode, expiresAt: data.expiresAt };
    }
    storeSession(data);
    setUser(data.user);
    return { ok: true };
  }, []);

  const verifyMfa = useCallback(async (userId, code) => {
    const data = await api.post("/auth/mfa/verify", { userId, code, audience: "web" });
    storeSession(data);
    setUser(data.user);
    return data;
  }, []);

  /** Store a session returned by invite-acceptance / password-reset completion. */
  const acceptSession = useCallback((data) => {
    storeSession(data);
    setUser(data.user);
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

  // Effective (database-backed) permissions from the server win when present;
  // the local mirror is only a pre-login/pre-/me fallback.
  const canPermission = useCallback(
    (permission) =>
      Boolean(user && (Array.isArray(user.permissions) ? user.permissions.includes(permission) : hasPermission(user.role, permission))),
    [user]
  );

  const value = useMemo(
    () => ({ user, loading, login, verifyMfa, logout, hasRole, canPermission, acceptSession }),
    [user, loading, login, verifyMfa, logout, hasRole, canPermission, acceptSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
