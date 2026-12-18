import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "../config";
import { createApiRequest } from "../utils/refreshRequest";

const TOKEN_KEY = "dpcris_agent_token";
const REFRESH_KEY = "dpcris_agent_refresh";

export async function getToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setSession({ accessToken, refreshToken, user }) {
  if (accessToken) await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
  if (refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  if (user) await SecureStore.setItemAsync("dpcris_agent_user", JSON.stringify(user));
}

export async function getStoredAgent() {
  const raw = await SecureStore.getItemAsync("dpcris_agent_user");
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function clearSession() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync("dpcris_agent_user");
}

async function getRefreshToken() {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

/**
 * Exchange the stored refresh token for a fresh pair (single-flighted by
 * createApiRequest). Returns null when there is no refresh token or the
 * server rejects it — the caller then clears the session and surfaces the
 * original 401. The offline SQLite queue is never touched here, so pending
 * captures survive the required re-login.
 */
async function refreshSession() {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;
  const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data?.accessToken) return null;
  await setSession(data);
  return data;
}

const request = createApiRequest({
  baseUrl: API_BASE_URL,
  getToken,
  refreshSession,
  onSessionExpired: () => clearSession(),
});

export const api = {
  get: (path) => request("GET", path),
  post: (path, body) => request("POST", path, body),
  put: (path, body) => request("PUT", path, body),
  patch: (path, body) => request("PATCH", path, body),
};

const DEVICE_KEY = "dpcris_device_id";

/** Stable per-install device ID used to bind reserved tracking-ID blocks. */
export async function getOrCreateDeviceId() {
  const existing = await SecureStore.getItemAsync(DEVICE_KEY);
  if (existing) return existing;
  const seg = (len) => {
    let value = "";
    const hex = "0123456789abcdef";
    for (let index = 0; index < len; index += 1) value += hex[Math.floor(Math.random() * 16)];
    return value;
  };
  const deviceId = `dev-${seg(12)}`;
  await SecureStore.setItemAsync(DEVICE_KEY, deviceId);
  return deviceId;
}

export async function login(email, password) {
  const data = await api.post("/auth/login", { email, password, audience: "field" });
  if (data.mfaRequired) {
    const err = new Error("This account requires MACRA MFA — use a field-agent account (e.g. agent@mps.mw).");
    err.code = "MFA_REQUIRED";
    throw err;
  }
  await setSession(data);
  return data;
}
