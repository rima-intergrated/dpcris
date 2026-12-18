import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, KeyRound, Loader2, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, apiErrorMessage } from "../services/api";
import { btnPrimary, cardCls, Field, inputCls } from "../components/ui";
import { cx } from "../utils/format";

const DEMO_ACCOUNTS = [
  { label: "MACRA Admin (MFA)", email: "admin@macra.mw" },
  { label: "MACRA Officer (MFA)", email: "officer@macra.mw" },
  { label: "MPS Operator Admin", email: "admin@mps.mw" },
];

export default function Login() {
  const { login, verifyMfa } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/";

  // Seeded demo credentials are pre-filled only in dev builds.
  const isDev = import.meta.env.DEV;
  const [email, setEmail] = useState(isDev ? "officer@macra.mw" : "");
  const [password, setPassword] = useState(isDev ? "Password123!" : "");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mfa, setMfa] = useState(null); // { userId, devCode, expiresAt }
  const [code, setCode] = useState("");
  const [mode, setMode] = useState("sign-in"); // "sign-in" | "forgot"
  const [notice, setNotice] = useState("");
  const [devResetLink, setDevResetLink] = useState("");

  const finish = () => navigate(from, { replace: true });

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await login(email.trim(), password);
      if (result.mfaRequired) {
        setMfa(result);
        if (result.devCode) setCode(result.devCode);
      } else {
        finish();
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Login failed. Check your email and password."));
    } finally {
      setBusy(false);
    }
  };

  const onForgotPassword = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setDevResetLink("");
    setBusy(true);
    try {
      const data = await api.post("/auth/forgot-password", { email: email.trim() });
      setNotice(data.message || "If an account exists for that email, a password reset link has been sent.");
      if (data.devLink) setDevResetLink(data.devLink);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not request a password reset. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const onVerifyMfa = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await verifyMfa(mfa.userId, code.trim());
      finish();
    } catch (err) {
      setError(apiErrorMessage(err, "MFA verification failed."));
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
          {mode === "forgot" ? (
            <form onSubmit={onForgotPassword} className="space-y-4">
              <h2 className="text-base font-bold text-gray-900">Forgot password?</h2>
              <p className="text-sm text-gray-600">
                Enter your account email and we will send you a secure, single-use reset link. It expires in
                about an hour — treat it like a password and do not share it.
              </p>
              <Field label="Email address">
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    className={cx(inputCls, "pl-9")}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="username"
                    placeholder="you@macra.mw"
                  />
                </div>
              </Field>
              {notice ? (
                <p role="status" className="rounded-lg border border-gray-300 bg-gray-100 px-3 py-2 text-sm text-gray-800">{notice}</p>
              ) : null}
              {devResetLink ? (
                <p className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">
                  Development mode — your reset link is{" "}
                  <a className="font-semibold underline break-all" href={devResetLink}>{devResetLink}</a>
                </p>
              ) : null}
              {error ? (
                <p role="alert" className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{error}</p>
              ) : null}
              <button type="submit" disabled={busy} className={cx(btnPrimary, "w-full justify-center py-2.5")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Send reset link
              </button>
              <button
                type="button"
                className="w-full text-center text-sm font-medium text-gray-600 hover:text-gray-800"
                onClick={() => { setMode("sign-in"); setError(""); setNotice(""); setDevResetLink(""); }}
              >
                Back to sign in
              </button>
            </form>
          ) : !mfa ? (
            <form onSubmit={onSubmit} className="space-y-4">
              <h2 className="text-base font-bold text-gray-900">Sign in</h2>
              <Field label="Email address">
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    className={cx(inputCls, "pl-9")}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="username"
                    placeholder="officer@macra.mw"
                    autoFocus
                  />
                </div>
              </Field>
              <Field label="Password" required>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
                  <input
                    className={cx(inputCls, "pl-9 pr-12")}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-redDark"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                  </button>
                </div>
              </Field>
              {error ? (
                <p role="alert" className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{error}</p>
              ) : null}
              <button type="submit" disabled={busy} className={cx(btnPrimary, "w-full justify-center py-2.5")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Sign in
              </button>
              <button
                type="button"
                className="w-full text-center text-sm font-medium text-macra-redDark hover:underline"
                onClick={() => { setMode("forgot"); setError(""); }}
              >
                Forgot password?
              </button>
              {isDev ? (
                <div className="rounded-lg bg-gray-50 px-3 py-3 text-xs text-gray-700">
                  <p className="font-semibold text-gray-900">Demo accounts (password: Password123!)</p>
                  <ul className="mt-1 space-y-1">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <li key={acc.email}>
                        <button
                          type="button"
                          className="inline-flex min-h-11 items-center font-medium text-macra-redDark underline-offset-2 hover:underline"
                          onClick={() => setEmail(acc.email)}
                        >
                          {acc.label}
                        </button>{" "}
                        — {acc.email}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-gray-600">MACRA accounts complete a simulated MFA step after password login.</p>
                </div>
              ) : null}
            </form>
          ) : (
            <form onSubmit={onVerifyMfa} className="space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-macra-redDark" />
                <h2 className="text-base font-bold text-gray-900">Two-step verification</h2>
              </div>
              <p className="text-sm text-gray-700">
                Enter the 6-digit code sent to your registered device (simulated).
                {mfa.expiresAt ? ` Expires ${new Date(mfa.expiresAt).toLocaleTimeString()}.` : ""}
              </p>
              {mfa.devCode ? (
                <p className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-gray-800">
                  Development mode — your code is <strong>{mfa.devCode}</strong> (pre-filled).
                </p>
              ) : null}
              <Field label="6-digit MFA code" id="login-mfa-code" required>
                <input
                  className={cx(inputCls, "text-center text-lg tracking-[0.4em]")}
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  required
                  autoComplete="one-time-code"
                  autoFocus
                />
              </Field>
              {error ? (
                <p role="alert" className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{error}</p>
              ) : null}
              <button type="submit" disabled={busy || code.length !== 6} className={cx(btnPrimary, "w-full justify-center py-2.5")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Verify & sign in
              </button>
              <button
                type="button"
                className="w-full text-center text-sm font-medium text-gray-600 hover:text-gray-800"
                onClick={() => {
                  setMfa(null);
                  setCode("");
                  setError("");
                }}
              >
                Back to sign in
              </button>
            </form>
          )}
        </div>
        <p className="mt-4 text-center text-xs leading-relaxed text-gray-300">
          Authorised MACRA & operator personnel only. All access is logged to the immutable audit trail.
          <br />
          Tracking a parcel as a consumer?{" "}
          <a href="/consumer/track" className="font-semibold text-white underline decoration-macra-red decoration-2 underline-offset-4">
            Open the consumer portal
          </a>
        </p>
      </div>
    </div>
  );
}
