import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "../config";

const TOKEN_KEY = "dpcris_consumer_token";
const REFRESH_KEY = "dpcris_consumer_refresh";
const TRACKING_TOKEN_KEY = "dpcris_tracking_token";

export async function getToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}
export async function getTrackingToken() {
  return SecureStore.getItemAsync(TRACKING_TOKEN_KEY);
}
export async function setTrackingToken(token) {
  if (token) await SecureStore.setItemAsync(TRACKING_TOKEN_KEY, token);
}
export async function setSession({ accessToken, refreshToken, user }) {
  if (accessToken) await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
  if (refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  if (user) await SecureStore.setItemAsync("dpcris_consumer_user", JSON.stringify(user));
}
export async function getStoredUser() {
  const raw = await SecureStore.getItemAsync("dpcris_consumer_user");
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export async function clearSession() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync("dpcris_consumer_user");
  await SecureStore.deleteItemAsync(TRACKING_TOKEN_KEY);
}

async function request(method, path, { body, trackingToken } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (trackingToken) headers.Authorization = `Bearer ${trackingToken}`;
  else {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const e = new Error("Network unavailable. Please check your connection and try again.");
    e.code = "NETWORK_ERROR";
    e.cause = err;
    throw e;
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
  get: (path, opts) => request("GET", path, opts),
  post: (path, body, opts) => request("POST", path, { body, ...(opts || {}) }),
  patch: (path, body, opts) => request("PATCH", path, { body, ...(opts || {}) }),
};

/** Multipart evidence upload (photo/document picked on-device). */
export async function uploadEvidence(complaintId, asset) {
  const token = await getToken();
  const form = new FormData();
  form.append("file", {
    uri: asset.uri,
    name: asset.fileName || `evidence-${Date.now()}.jpg`,
    type: asset.mimeType || "image/jpeg",
  });
  const res = await fetch(`${API_BASE_URL}/complaints/${complaintId}/evidence`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || "Evidence upload failed");
    err.status = res.status;
    throw err;
  }
  return data;
}
