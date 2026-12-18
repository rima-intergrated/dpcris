import axios from "axios";
import { apiErrorMessage } from "./api";

/**
 * Consumer (PWA) API client — deliberately separate from the Command Centre
 * client in ./api.js:
 *  - its own localStorage keys, so a consumer sign-in on the same origin
 *    never clobbers a MACRA officer's web session (and vice versa);
 *  - audience "consumer" sessions only;
 *  - no redirect-to-/login on expiry (the tracked-parcel OTP flow is
 *    account-free, so an expired consumer session just clears itself).
 *
 * Parcel-scoped tracking tokens (short-lived, from OTP verification) are
 * sent per-request via `trackingTokenAuth(token)` headers, mirroring the
 * mobile consumer app.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/v1";

export const CONSUMER_TOKEN_KEY = "dpcris_consumer_access_token";
export const CONSUMER_REFRESH_KEY = "dpcris_consumer_refresh_token";
export const CONSUMER_USER_KEY = "dpcris_consumer_user";
export const TRACKING_TOKEN_KEY = "dpcris_tracking_token";

const client = axios.create({ baseURL: BASE_URL, timeout: 20000 });

export function getStoredConsumerUser() {
  try {
    return JSON.parse(localStorage.getItem(CONSUMER_USER_KEY) || "null");
  } catch {
    return null;
  }
}

export function storeConsumerSession({ accessToken, refreshToken, user }) {
  if (accessToken) localStorage.setItem(CONSUMER_TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(CONSUMER_REFRESH_KEY, refreshToken);
  if (user) localStorage.setItem(CONSUMER_USER_KEY, JSON.stringify(user));
}

export function clearConsumerSession() {
  localStorage.removeItem(CONSUMER_TOKEN_KEY);
  localStorage.removeItem(CONSUMER_REFRESH_KEY);
  localStorage.removeItem(CONSUMER_USER_KEY);
  localStorage.removeItem(TRACKING_TOKEN_KEY);
}

export function getTrackingToken() {
  return localStorage.getItem(TRACKING_TOKEN_KEY);
}

export function setTrackingToken(token) {
  if (token) localStorage.setItem(TRACKING_TOKEN_KEY, token);
}

/** Clear only the parcel tracking token (consumer account session is kept). */
export function clearTrackingToken() {
  localStorage.removeItem(TRACKING_TOKEN_KEY);
}

/** Header block for parcel-scoped tracking-token requests. */
export function trackingTokenAuth(token) {
  return { headers: { Authorization: `Bearer ${token}` }, trackingTokenUsed: true };
}

client.interceptors.request.use((config) => {
  // Per-request Authorization (tracking token) wins when the caller set one.
  if (!config.headers.Authorization) {
    const token = localStorage.getItem(CONSUMER_TOKEN_KEY);
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const url = original?.url || "";
    const isAuthCall = url.includes("/auth/login") || url.includes("/auth/register") || url.includes("/auth/refresh");
    const usedTrackingToken = Boolean(original?.headers?.Authorization && error.config?.trackingTokenUsed);
    if (
      error.response?.status === 401 &&
      error.response?.data?.error?.code === "SESSION_INVALID" &&
      !original._retried &&
      !isAuthCall &&
      !usedTrackingToken
    ) {
      original._retried = true;
      const refreshToken = localStorage.getItem(CONSUMER_REFRESH_KEY);
      if (refreshToken) {
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${BASE_URL}/auth/refresh`, { refreshToken })
              .then((res) => {
                storeConsumerSession(res.data);
                return res.data.accessToken;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }
          const fresh = await refreshPromise;
          if (fresh) {
            original.headers.Authorization = `Bearer ${fresh}`;
            return client(original);
          }
        } catch {
          /* fall through: clear the consumer session only */
        }
      }
      clearConsumerSession();
    }
    return Promise.reject(error);
  }
);

const unwrap = (promise) => promise.then((r) => r.data);

export const consumerApi = {
  get: (url, config) => unwrap(client.get(url, config)),
  post: (url, body, config) => unwrap(client.post(url, body, config)),
  patch: (url, body, config) => unwrap(client.patch(url, body, config)),
  /** Multipart evidence upload (photo/PDF picked or captured on-device). */
  uploadEvidence: (complaintId, file) => {
    const form = new FormData();
    form.append("file", file);
    return unwrap(
      client.post(`/complaints/${complaintId}/evidence`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      })
    );
  },
};

export async function consumerLogin(email, password) {
  const data = await consumerApi.post("/auth/login", { email, password, audience: "consumer" });
  if (data.mfaRequired) {
    throw new Error("MACRA accounts use the Command Centre, not the consumer portal.");
  }
  storeConsumerSession(data);
  return data.user;
}

export async function consumerRegister({ fullName, email, phone, password }) {
  const data = await consumerApi.post("/auth/register", { fullName, email, phone, password });
  storeConsumerSession(data);
  return data.user;
}

export async function consumerLogout() {
  try {
    await consumerApi.post("/auth/logout", {});
  } catch {
    /* session is cleared locally regardless */
  }
  clearConsumerSession();
}

export { apiErrorMessage };
