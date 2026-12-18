import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { consumerLogin, consumerRegister } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import { btnGhost, btnPrimary, cardCls, ErrorBanner, Field, inputCls } from "../components/ui";
import { cx } from "../utils/format";

/** Consumer sign-in / registration (audience "consumer"). Shared by the Account tab and the complaints gate. */
export default function ConsumerAuthForm({ onLoggedIn }) {
  const [mode, setMode] = useState("login"); // login | register
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <div className={cx(cardCls, "p-4 sm:p-5")}>
      <div className="mb-4 flex gap-2" role="group" aria-label="Sign in or register">
        <button
          type="button"
          onClick={() => setMode("login")}
          aria-pressed={mode === "login"}
          className={cx(mode === "login" ? btnPrimary : btnGhost, "flex-1 justify-center")}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => setMode("register")}
          aria-pressed={mode === "register"}
          className={cx(mode === "register" ? btnPrimary : btnGhost, "flex-1 justify-center")}
        >
          Register
        </button>
      </div>
      <form onSubmit={submit} className="space-y-3">
        {mode === "register" ? (
          <>
            <Field label="Full name" id="consumer-fullname" required>
              <input className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
            </Field>
            <Field
              label="Phone (used for parcel verification)"
              id="consumer-phone"
              required
              hint="The phone on your parcels — in +265… or 0888… format. You will use this number to verify parcel tracking."
            >
              <input
                className={inputCls}
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                autoComplete="tel"
                placeholder="+265888000111 or 0888000111"
              />
            </Field>
          </>
        ) : null}
        <Field
          label="Email"
          id="consumer-email"
          required
          hint={mode === "login" ? "Sign in with the email you registered with." : undefined}
        >
          <input
            className={inputCls}
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
            placeholder="you@example.mw"
          />
        </Field>
        <Field
          label="Password"
          required
          hint={mode === "register" ? "At least 8 characters. You will need it every time you sign in for complaints." : undefined}
        >
          <div className="relative">
            <input
              className={cx(inputCls, "pr-12")}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === "register" ? 8 : undefined}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal"
            >
              {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </Field>
        <ErrorBanner message={error} />
        <button type="submit" disabled={busy} className={cx(btnPrimary, "w-full justify-center")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {mode === "register" ? "Create account" : "Sign in"}
        </button>
      </form>
      {import.meta.env.DEV ? (
        <p className="mt-3 text-xs leading-relaxed text-gray-600">
          Demo (seeded, dev only): consumer@example.mw / Password123! — phone +265888000111.
        </p>
      ) : null}
      <p className="mt-2 text-xs leading-relaxed text-gray-600">
        Tracking itself needs no account: tracking ID + parcel phone → SMS verification code.
      </p>
    </div>
  );
}
