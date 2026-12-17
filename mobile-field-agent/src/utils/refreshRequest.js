/**
 * API request helper with single-flight refresh-token recovery.
 *
 * Field agents routinely work offline past the 1-hour access-token expiry;
 * without this, the first sync after reconnecting fails 401 even though the
 * 7-day refresh token is valid. On a SESSION_INVALID 401 the request is
 * retried exactly once with a freshly minted token (concurrent failures
 * share one refresh call). If the refresh itself fails, `onSessionExpired`
 * fires (caller clears the stored session; the offline SQLite queue is
 * untouched, so pending captures survive re-login).
 *
 * Dependencies are injected so this logic is unit-testable without
 * expo-secure-store / expo-constants (see test/refreshRequest.test.mjs).
 */
const AUTH_PATHS = ["/auth/login", "/auth/mfa/verify", "/auth/refresh"];

export function isAuthPath(path) {
  return AUTH_PATHS.some((authPath) => String(path).includes(authPath));
}

export function createApiRequest({ baseUrl, getToken, refreshSession, onSessionExpired, fetchImpl = fetch }) {
  let refreshPromise = null;

  const attemptRefresh = () => {
    if (!refreshPromise) {
      refreshPromise = (async () => {
        try {
          const tokens = await refreshSession();
          return tokens?.accessToken || null;
        } catch {
          return null;
        }
      })().finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  };

  async function request(method, path, body, retried = false) {
    const token = await getToken();
    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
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
    if (res.ok) return data;

    const error = new Error(data?.error?.message || `Request failed (${res.status})`);
    error.status = res.status;
    error.code = data?.error?.code || null;
    error.details = data?.error?.details;

    if (res.status === 401 && error.code === "SESSION_INVALID" && !retried && !isAuthPath(path)) {
      const fresh = await attemptRefresh();
      if (fresh && fresh !== token) {
        return request(method, path, body, true);
      }
      onSessionExpired?.();
    }
    throw error;
  }

  return request;
}
