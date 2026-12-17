import axios from "axios";

/**
 * DPCRIS API client.
 * - Base URL: VITE_API_BASE_URL, else relative /api/v1 (Vite dev proxy -> :4000).
 * - Access token in localStorage; on SESSION_INVALID 401s it attempts one
 *   refresh-token exchange and retries the original request once.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/v1";

export const TOKEN_KEY = "dpcris_access_token";
export const REFRESH_KEY = "dpcris_refresh_token";
export const USER_KEY = "dpcris_user";

const client = axios.create({ baseURL: BASE_URL, timeout: 20000 });

export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || "null");
  } catch {
    return null;
  }
}

export function storeSession({ accessToken, refreshToken, user }) {
  if (accessToken) localStorage.setItem(TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshPromise = null;

async function tryRefresh() {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${BASE_URL}/auth/refresh`, { refreshToken })
      .then((res) => {
        storeSession(res.data);
        return res.data.accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const url = original?.url || "";
    const isAuthCall = url.includes("/auth/login") || url.includes("/auth/mfa") || url.includes("/auth/refresh");
    if (
      error.response?.status === 401 &&
      error.response?.data?.error?.code === "SESSION_INVALID" &&
      !original._retried &&
      !isAuthCall
    ) {
      original._retried = true;
      try {
        const fresh = await tryRefresh();
        if (fresh) {
          original.headers.Authorization = `Bearer ${fresh}`;
          return client(original);
        }
      } catch {
        /* fall through to session expiry */
      }
      clearSession();
      if (
        window.location.pathname !== "/login" &&
        !window.location.pathname.startsWith("/consumer")
      ) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

const unwrap = (promise) => promise.then((r) => r.data);

export const api = {
  get: (url, params) => unwrap(client.get(url, { params })),
  post: (url, body, config) => unwrap(client.post(url, body, config)),
  patch: (url, body) => unwrap(client.patch(url, body)),
  delete: (url) => unwrap(client.delete(url)),
  /** Fetch a binary download (evidence file / evidence pack) as a Blob. */
  getBlob: (url) =>
    client.get(url, { responseType: "blob" }).then((r) => r.data),
  /** Multipart upload helper (evidence). */
  upload: (url, formData) =>
    unwrap(
      client.post(url, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
    ),
};

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function apiErrorMessage(err, fallback = "Something went wrong. Please try again.") {
  const data = err?.response?.data;
  if (data?.error?.message) return data.error.message;
  if (Array.isArray(data?.error?.details)) {
    return data.error.details.map((d) => d.msg || d.message).filter(Boolean).join("; ") || fallback;
  }
  if (err?.message === "Network Error") return "Cannot reach the DPCRIS API. Is the server running on port 4000?";
  return err?.message || fallback;
}

export default client;
