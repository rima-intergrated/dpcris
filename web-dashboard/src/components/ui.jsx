import { Children, cloneElement, isValidElement, useEffect, useId, useRef } from "react";
import { AlertTriangle, CheckCircle2, Loader2, X } from "lucide-react";
import { cx, prettyEnum } from "../utils/format";

// MACRA palette: primary red #FE0002 (+ darker redDark #C40002 for text/hovers),
// neutral grays (ink #212121 softens pure black), and white. Inter via global CSS/Tailwind.
// Solid red fills for small text use redDark (#C40002, white text 6.27:1) rather than the
// bright brand red (#FE0002, white text 4.03:1) so buttons/badges pass WCAG AA; the bright
// red stays for large graphic fills (logo mark, focus rings, accents).
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-redDark focus-visible:ring-offset-2";

// min-h-11 (44px) = WCAG touch target; text-base on mobile prevents iOS Safari focus auto-zoom.
export const inputCls = `min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-800 shadow-sm outline-none transition focus:border-macra-red focus:ring-2 focus:ring-macra-red/25 sm:text-sm`;
export const labelCls = "mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600";
export const btnPrimary = `inline-flex min-h-11 items-center gap-2 rounded-lg bg-macra-redDark px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDeep disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const btnBlack = `inline-flex min-h-11 items-center gap-2 rounded-lg bg-macra-charcoal px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDeep disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const btnGhost = `inline-flex min-h-11 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
// Destructive actions read as outlined red (not a second identical solid-primary button).
export const btnDanger = `inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-macra-redDark bg-white px-4 py-2 text-sm font-semibold text-macra-redDark shadow-sm transition hover:bg-macra-red/10 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const cardCls = "rounded-xl border border-gray-200 bg-white shadow-card";

const TONES = {
  red: "bg-macra-redDark text-white ring-macra-redDark",
  ink: "bg-gray-800 text-white ring-gray-800",
  redSoft: "bg-macra-red/10 text-macra-redDark ring-macra-red/30",
  graySoft: "bg-gray-100 text-gray-700 ring-gray-300",
  outline: "bg-white text-gray-700 ring-gray-300",
  muted: "bg-gray-100 text-gray-600 ring-gray-200",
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
    <div className={cx(cardCls, "p-4 transition hover:shadow-md")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{label}</p>
          <p className={cx("mt-1 text-2xl font-bold leading-tight", tone)}>{value}</p>
          {sub ? <p className="mt-1 text-xs text-gray-600">{sub}</p> : null}
        </div>
        {Icon ? (
          <span className="rounded-lg bg-macra-red/10 p-2 text-macra-redDark" aria-hidden="true">
            <Icon className="h-5 w-5" />
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function Spinner({ label = "Loading…" }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center justify-center gap-2 py-10 text-sm font-medium text-gray-600">
      <Loader2 className="h-5 w-5 animate-spin text-macra-red" aria-hidden="true" />
      {label}
    </div>
  );
}

export function EmptyState({ title, hint, action }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
      <p className="text-sm font-semibold text-gray-800">{title}</p>
      {hint ? <p className="mt-1 text-sm text-gray-600">{hint}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-macra-red/30 bg-macra-red/10 px-4 py-3 text-sm text-gray-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-macra-redDark" aria-hidden="true" />
      <div className="flex-1">{message}</div>
      {onRetry ? (
        <button onClick={onRetry} className={`-my-2 inline-flex min-h-11 items-center rounded-lg px-3 font-semibold underline underline-offset-2 hover:text-macra-redDark ${FOCUS_RING}`}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

/** Success/informational notice (announced politely to screen readers). */
export function Notice({ children }) {
  if (!children) return null;
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-sm text-gray-800">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gray-700" aria-hidden="true" />
      <span className="flex-1">{children}</span>
    </p>
  );
}

export function Modal({ open, onClose, title, children, footer, wide = false }) {
  const titleId = useId();
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/60 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => onCloseRef.current?.()}
    >
      <div
        ref={panelRef}
        onClick={(event) => event.stopPropagation()}
        className={cx(
          "max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl",
          wide ? "max-w-3xl" : "max-w-lg"
        )}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-gray-200 bg-white px-5 py-3">
          <h2 id={titleId} className="text-base font-bold text-gray-900">{title}</h2>
          <button
            ref={closeRef}
            onClick={() => onCloseRef.current?.()}
            className={`-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-gray-900 ${FOCUS_RING}`}
            aria-label="Close"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer ? <div className="border-t border-gray-200 bg-gray-50 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function JsonView({ data }) {
  if (data == null) return <span className="text-xs text-gray-600">—</span>;
  return (
    <pre className="max-h-64 overflow-auto rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-800">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}

/**
 * Labelled field. Pass `id` to wire the control + hint together
 * (control gets id + aria-describedby=<id>-hint); `required` adds a
 * visible marker. Without `id`, behaviour is the original implicit-label wrap.
 */
export function Field({ label, children, hint, id, required }) {
  const hintId = id && hint ? `${id}-hint` : undefined;
  let control = children;
  // Only real form controls can carry id/aria-describedby; wrapper elements
  // (e.g. icon+input rows) keep the implicit label association instead.
  const loneChild = Children.count(children) === 1 && isValidElement(children) ? Children.only(children) : null;
  if (id && loneChild && typeof loneChild.type === "string" && ["input", "select", "textarea"].includes(loneChild.type)) {
    control = cloneElement(children, {
      id,
      ...(hintId ? { "aria-describedby": hintId } : {}),
      ...(required ? { required: true } : {}),
    });
  }
  return (
    <label className="block" htmlFor={id}>
      <span className={labelCls}>
        {label}
        {required ? (
          <>
            <span aria-hidden="true" className="text-macra-redDark"> *</span>
            <span className="sr-only"> (required)</span>
          </>
        ) : null}
      </span>
      {control}
      {hint ? (
        <span id={hintId} className="mt-1 block text-xs leading-relaxed text-gray-600">{hint}</span>
      ) : null}
    </label>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="border-l-4 border-macra-red pl-4">
        <h1 className="break-words text-xl font-bold text-gray-900 sm:text-2xl">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-gray-600">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
