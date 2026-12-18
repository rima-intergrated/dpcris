import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, Loader2 } from "lucide-react";
import { api, apiErrorMessage, storeSession } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { btnPrimary, cardCls, Field, inputCls } from "../components/ui";
import { cx } from "../utils/format";

const COMMAND_ROLES = ["MACRA_ADMIN", "MACRA_OFFICER", "OPERATOR_ADMIN"];

/**
 * Single-use invite / password-reset landing page.
 * The token is read once from the URL and immediately scrubbed from the
 * address bar/history so it does not linger or leak via referrers.
 */
export default function SetPassword() {
  const [searchParams] = useSearchParams();
  const { acceptSession } = useAuth();
  const navigate = useNavigate();

  const link = useMemo(() => {
    const token = searchParams.get("token") || "";
    const type = searchParams.get("type") === "reset" ? "reset" : "invite";
    return { token, type };
  }, [searchParams]);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState("");

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const isReset = link.type === "reset";

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!link.token) {
      setError("This page needs a valid link. Please use the link from your email or SMS, or request a new one.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const data = await api.post(isReset ? "/auth/reset-password" : "/auth/accept-invite", {
        token: link.token,
        password,
      });
      if (data.mfaRequired) {
        setDoneMessage("Password saved. Go to sign in and complete two-step verification with your new password.");
        return;
      }
      if (COMMAND_ROLES.includes(data.user?.role) && data.accessToken) {
        // Prefer the live context setter; fall back to storing the session
        // directly + full reload if this page was loaded against a stale
        // provider instance (e.g. dev-server HMR after AuthContext changed).
        if (typeof acceptSession === "function") {
          acceptSession(data);
          navigate("/", { replace: true });
        } else {
          storeSession(data);
          window.location.href = "/";
        }
        return;
      }
      setDoneMessage(
        data.message || "Password saved. You can now sign in with your new password in the mobile app."
      );
    } catch (err) {
      setError(apiErrorMessage(err, "This link is invalid or has expired. Please request a new link."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-macra-charcoal px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-macra-red text-2xl font-extrabold text-white" aria-hidden="true">
            D
          </span>
          <h1 className="mt-4 text-2xl font-bold text-white">DPCRIS Command Centre</h1>
          <p className="mt-1 text-sm text-gray-300">
            Digital Postal and Courier Regulatory Information System · MACRA Malawi
          </p>
        </div>

        <div className={cx(cardCls, "p-6")}>
          {doneMessage ? (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-gray-900">{isReset ? "Password updated" : "Account activated"}</h2>
              <p className="rounded-lg border border-gray-300 bg-gray-100 px-3 py-2 text-sm text-gray-800">{doneMessage}</p>
              <Link to="/login" className={cx(btnPrimary, "block w-full py-2.5 text-center")}>
                Go to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <h2 className="text-base font-bold text-gray-900">
                {isReset ? "Set a new password" : "Activate your account"}
              </h2>
              <p className="text-sm text-gray-600">
                {isReset
                  ? "Choose a new password for your DPCRIS account. This link works once and expires soon - all other signed-in sessions will be signed out."
                  : "Welcome to DPCRIS. Choose a password for your account - this invite link works once."}
              </p>
              <Field label="New password">
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    className={cx(inputCls, "pl-9")}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                  />
                </div>
              </Field>
              <Field label="Confirm new password">
                <input
                  className={inputCls}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                />
              </Field>
              {error ? (
                <p className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{error}</p>
              ) : null}
              <button type="submit" disabled={busy} className={cx(btnPrimary, "w-full justify-center py-2.5")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {isReset ? "Save new password" : "Set password & activate"}
              </button>
              <p className="text-center text-xs text-gray-500">
                Link not working? Ask your administrator to send a new one, or{" "}
                <Link to="/login" className="font-semibold text-macra-redDark underline">request a password reset</Link>.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
