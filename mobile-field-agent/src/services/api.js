import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "../config";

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

async function request(method, path, body) {
  const token = await getToken();
  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const networkError = new Error("Network unavailable — request queued offline where applicable.");
    networkError.code = "NETWORK_ERROR";
    networkError.cause = err;
    throw networkError;
  }
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error?.code || null;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request("GET", path),
  post: (path, body) => request("POST", path, body),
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
