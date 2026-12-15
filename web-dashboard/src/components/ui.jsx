import { AlertTriangle, Loader2 } from "lucide-react";
import { cx, prettyEnum } from "../utils/format";

// MACRA palette: primary red #FE0002 (+ darker redDark #C40002 for text/hovers),
// neutral grays (ink #212121 softens pure black), and white. Inter via global CSS/Tailwind.
export const inputCls =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 shadow-sm outline-none transition focus:border-macra-red focus:ring-2 focus:ring-macra-red/25";
export const labelCls = "mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500";
export const btnPrimary =
  "inline-flex items-center gap-2 rounded-lg bg-macra-red px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDark disabled:cursor-not-allowed disabled:opacity-60";
export const btnBlack =
  "inline-flex items-center gap-2 rounded-lg bg-gray-800 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDark disabled:cursor-not-allowed disabled:opacity-60";
export const btnGhost =
  "inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60";
export const btnDanger =
  "inline-flex items-center gap-2 rounded-lg bg-macra-red px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDark disabled:cursor-not-allowed disabled:opacity-60";
export const cardCls = "rounded-xl border border-gray-200 bg-white shadow-card";

const TONES = {
  red: "bg-macra-red text-white ring-macra-red",
  ink: "bg-gray-800 text-white ring-gray-800",
  redSoft: "bg-macra-red/10 text-macra-redDark ring-macra-red/30",
  graySoft: "bg-gray-100 text-gray-700 ring-gray-300",
  outline: "bg-white text-gray-700 ring-gray-300",
  muted: "bg-gray-100 text-gray-500 ring-gray-200",
};

export function Badge({ tone = "muted", children, className }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        TONES[tone] || TONES.muted,
        className
      )}
    >
      {children}
    </span>
  );
}

const PARCEL_TONES = {
  REGISTERED: "outline",
  DISPATCHED: "graySoft",
  IN_TRANSIT: "redSoft",
  ARRIVED: "graySoft",
  COLLECTED: "ink",
  RETURNED: "red",
  CANCELLED: "muted",
};
export function ParcelStatusBadge({ status }) {
  return <Badge tone={PARCEL_TONES[status] || "muted"}>{prettyEnum(status)}</Badge>;
}

const SLA_TONES = { ON_TIME: "ink", AT_RISK: "redSoft", DELAYED: "red", UNKNOWN: "muted" };
export function SlaBadge({ status }) {
  return <Badge tone={SLA_TONES[status] || "muted"}>{prettyEnum(status)}</Badge>;
}

const LICENSE_TONES = { VALID: "ink", EXPIRED: "redSoft", SUSPENDED: "red", PENDING: "muted" };
export function LicenseBadge({ status }) {
  return <Badge tone={LICENSE_TONES[status] || "muted"}>{prettyEnum(status)}</Badge>;
}

const SEVERITY_TONES = { LOW: "muted", MEDIUM: "outline", HIGH: "redSoft", CRITICAL: "red" };
export function SeverityBadge({ severity }) {
  return <Badge tone={SEVERITY_TONES[severity] || "muted"}>{prettyEnum(severity)}</Badge>;
}

const COMPLAINT_TONES = {
  OPEN: "redSoft",
  UNDER_REVIEW: "outline",
  ESCALATED: "red",
  RESOLVED: "ink",
  CLOSED: "muted",
  REJECTED: "muted",
};
export function ComplaintStatusBadge({ status }) {
  return <Badge tone={COMPLAINT_TONES[status] || "muted"}>{prettyEnum(status)}</Badge>;
}

export function GuardrailStatusBadge({ status }) {
  const tones = { TRIGGERED: "red", OVERRIDDEN: "redSoft", RESOLVED: "ink" };
  return <Badge tone={tones[status] || "muted"}>{prettyEnum(status)}</Badge>;
}

export function ConsentBadge({ consent }) {
  return consent ? (
    <Badge tone="ink">Consent: Yes</Badge>
  ) : (
    <Badge tone="muted">Consent: No</Badge>
  );
}

export function StatCard({ icon: Icon, label, value, sub, tone = "text-gray-900" }) {
  return (
    <div className={cx(cardCls, "p-4")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
          <p className={cx("mt-1 text-2xl font-bold leading-tight", tone)}>{value}</p>
          {sub ? <p className="mt-1 text-xs text-gray-500">{sub}</p> : null}
        </div>
        {Icon ? (
          <span className="rounded-lg bg-macra-red/10 p-2 text-macra-redDark">
            <Icon className="h-5 w-5" />
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function Spinner({ label = "Loading…" }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm font-medium text-gray-500">
      <Loader2 className="h-5 w-5 animate-spin text-macra-red" />
      {label}
    </div>
  );
}

export function EmptyState({ title, hint }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
      <p className="text-sm font-semibold text-gray-800">{title}</p>
      {hint ? <p className="mt-1 text-sm text-gray-500">{hint}</p> : null}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-macra-red/30 bg-macra-red/10 px-4 py-3 text-sm text-gray-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-macra-redDark" />
      <div className="flex-1">{message}</div>
      {onRetry ? (
        <button onClick={onRetry} className="font-semibold underline underline-offset-2 hover:text-macra-redDark">
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide = false }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div
        className={cx(
          "max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl",
          wide ? "max-w-3xl" : "max-w-lg"
        )}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4">
          <h2 className="text-base font-bold text-gray-900">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-900"
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer ? <div className="border-t border-gray-200 bg-gray-50 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function JsonView({ data }) {
  if (data == null) return <span className="text-xs text-gray-400">—</span>;
  return (
    <pre className="max-h-64 overflow-auto rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-800">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-gray-400">{hint}</span> : null}
    </label>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-sm text-gray-500">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
