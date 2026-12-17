import { useState } from "react";
import { Loader2 } from "lucide-react";
import { consumerLogin, consumerRegister } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import { btnGhost, btnPrimary, cardCls, ErrorBanner, Field, inputCls } from "../components/ui";
import { cx } from "../utils/format";

/** Consumer sign-in / registration (audience "consumer"). Shared by the Account tab and the complaints gate. */
export default function ConsumerAuthForm({ onLoggedIn }) {
  const [mode, setMode] = useState("login"); // login | register
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("consumer@example.mw");
  const [phone, setPhone] = useState("+265888000111");
  const [password, setPassword] = useState("Password123!");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const user =
        mode === "register"
          ? await consumerRegister({ fullName: fullName.trim(), email: email.trim(), phone: phone.trim(), password })
          : await consumerLogin(email.trim(), password);
      onLoggedIn(user);
    } catch (err) {
      setError(apiErrorMessage(err, "Authentication failed. Check your details and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx(cardCls, "p-5")}>
      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setMode("login")}
          className={cx(mode === "login" ? btnPrimary : btnGhost, "flex-1 justify-center")}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => setMode("register")}
          className={cx(mode === "register" ? btnPrimary : btnGhost, "flex-1 justify-center")}
        >
          Register
        </button>
      </div>
      <form onSubmit={submit} className="space-y-3">
        {mode === "register" ? (
          <>
            <Field label="Full name">
              <input className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
            </Field>
            <Field label="Phone (used for parcel verification)">
              <input
                className={inputCls}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                autoComplete="tel"
                placeholder="+265…"
              />
            </Field>
          </>
        ) : null}
        <Field label="Email">
          <input
            className={inputCls}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
          />
        </Field>
        <Field label="Password">
          <input
            className={inputCls}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete={mode === "register" ? "new-password" : "current-password"}
          />
        </Field>
        <ErrorBanner message={error} />
        <button type="submit" disabled={busy} className={cx(btnPrimary, "w-full justify-center py-2.5")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mode === "register" ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="mt-3 text-xs leading-relaxed text-gray-500">
        Demo (seeded): consumer@example.mw / Password123! — phone +265888000111.
        Tracking itself needs no account: tracking ID + parcel phone → SMS verification code.
      </p>
    </div>
  );
}
