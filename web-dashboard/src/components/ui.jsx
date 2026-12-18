import { Children, cloneElement, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Loader2, X } from "lucide-react";
import { cx, prettyEnum } from "../utils/format";

// MACRA palette: primary red #FE0002 (+ darker redDark #C40002 for text/hovers),
// neutral grays (ink #212121 softens pure black), and white. Inter via global CSS/Tailwind.
// Solid red fills for small text use redDark (#C40002, white text 6.27:1) rather than the
// bright brand red (#FE0002, white text 4.03:1) so buttons/badges pass WCAG AA; the bright
// red stays for large graphic fills (logo mark, focus rings, accents).
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2";

// min-h-11 (44px) = WCAG touch target; text-base on mobile prevents iOS Safari focus auto-zoom.
export const inputCls = `min-h-11 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-800 shadow-sm outline-none transition focus:border-gray-600 focus:ring-2 focus:ring-macra-charcoal/25 sm:text-sm`;
export const labelCls = "mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600";
export const btnPrimary = `inline-flex min-h-11 items-center gap-2 rounded-xl bg-macra-redDark px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDeep disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const btnBlack = `inline-flex min-h-11 items-center gap-2 rounded-xl bg-macra-charcoal px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDeep disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const btnGhost = `inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
// Destructive actions use a deep-red solid fill (no border) to stay distinct
// from the primary redDark button.
export const btnDanger = `inline-flex min-h-11 items-center gap-2 rounded-xl bg-macra-redDeep px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-macra-redDark disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const cardCls = "rounded-2xl border border-gray-200 bg-white shadow-sm";

// Semantic status tones (soft tints, dark text — WCAG AA on the tint):
// success = emerald, warning = amber, info = sky, danger = red, plus neutrals.
// Status is the one place hues beyond MACRA red/charcoal are used, so state
// (delivered / at-risk / delayed / in-transit…) reads at a glance like modern
// tracking apps; all non-status chrome stays MACRA red/charcoal/gray.
const TONES = {
  red: "bg-macra-redDark text-white ring-macra-redDark",
  ink: "bg-gray-800 text-white ring-gray-800",
  redSoft: "bg-macra-red/10 text-macra-redDark ring-gray-300",
  graySoft: "bg-gray-100 text-gray-700 ring-gray-300",
  outline: "bg-white text-gray-700 ring-gray-300",
  muted: "bg-gray-100 text-gray-600 ring-gray-200",
  success: "bg-emerald-50 text-emerald-800 ring-emerald-600/25",
  warning: "bg-amber-50 text-amber-800 ring-amber-600/30",
  danger: "bg-red-50 text-red-800 ring-red-600/25",
  info: "bg-sky-50 text-sky-800 ring-sky-600/25",
};

export function Badge({ tone = "muted", children, className, dot = false }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        TONES[tone] || TONES.muted,
        className
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

// Parcel lifecycle: neutral when created, blue when handed over/in network
// motion is amber while moving, green at destination and on collection.
const PARCEL_TONES = {
  REGISTERED: "graySoft",
  DISPATCHED: "info",
  IN_TRANSIT: "warning",
  ARRIVED: "success",
  COLLECTED: "success",
  RETURNED: "danger",
  CANCELLED: "muted",
};
export function ParcelStatusBadge({ status }) {
  return (
    <Badge tone={PARCEL_TONES[status] || "muted"} dot>
      {prettyEnum(status)}
    </Badge>
  );
}

const SLA_TONES = { ON_TIME: "success", AT_RISK: "warning", DELAYED: "danger", UNKNOWN: "muted" };
export function SlaBadge({ status }) {
  return (
    <Badge tone={SLA_TONES[status] || "muted"} dot>
      {prettyEnum(status)}
    </Badge>
  );
}

const LICENSE_TONES = { VALID: "success", EXPIRED: "warning", SUSPENDED: "danger", PENDING: "muted" };
export function LicenseBadge({ status }) {
  return (
    <Badge tone={LICENSE_TONES[status] || "muted"} dot>
      {prettyEnum(status)}
    </Badge>
  );
}

const SEVERITY_TONES = { LOW: "muted", MEDIUM: "info", HIGH: "warning", CRITICAL: "danger" };
export function SeverityBadge({ severity }) {
  return (
    <Badge tone={SEVERITY_TONES[severity] || "muted"} dot>
      {prettyEnum(severity)}
    </Badge>
  );
}

const COMPLAINT_TONES = {
  OPEN: "warning",
  UNDER_REVIEW: "info",
  ESCALATED: "danger",
  RESOLVED: "success",
  CLOSED: "muted",
  REJECTED: "danger",
};
export function ComplaintStatusBadge({ status }) {
  return (
    <Badge tone={COMPLAINT_TONES[status] || "muted"} dot>
      {prettyEnum(status)}
    </Badge>
  );
}

export function GuardrailStatusBadge({ status }) {
  const tones = { TRIGGERED: "danger", OVERRIDDEN: "warning", RESOLVED: "success" };
  return (
    <Badge tone={tones[status] || "muted"} dot>
      {prettyEnum(status)}
    </Badge>
  );
}

export function ConsentBadge({ consent }) {
  return consent ? (
    <Badge tone="success" dot>
      Consent: Yes
    </Badge>
  ) : (
    <Badge tone="muted" dot>
      Consent: No
    </Badge>
  );
}

/** DPCRIS brand mark (parcel + delivery check on MACRA red) — same artwork as the app icons. */
export function BrandMark({ className = "h-10 w-10", label = "DPCRIS" }) {
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={label} xmlns="http://www.w3.org/2000/svg">
      <rect width="100" height="100" rx="22" fill="#FE0002" />
      <rect x="24" y="24" width="52" height="52" rx="9" fill="#FFFFFF" />
      <rect x="45" y="24" width="10" height="14" fill="#FE0002" />
      <polyline
        points="34.5,52 45.5,63 67.5,38"
        fill="none"
        stroke="#FE0002"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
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
          <span className="rounded-xl bg-macra-red/10 p-2 text-macra-redDark" aria-hidden="true">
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
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-gray-300 bg-macra-red/10 px-4 py-3 text-sm text-gray-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-macra-redDark" aria-hidden="true" />
      <div className="flex-1">{message}</div>
      {onRetry ? (
        <button onClick={onRetry} className={`-my-2 inline-flex min-h-11 items-center rounded-xl px-3 font-semibold underline underline-offset-2 hover:text-macra-redDark ${FOCUS_RING}`}>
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
    <p role="status" className="flex items-start gap-2 rounded-xl border border-gray-300 bg-gray-100 px-3 py-2.5 text-sm text-gray-800">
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
            className={`-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100 hover:text-gray-900 ${FOCUS_RING}`}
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
    <pre className="max-h-64 overflow-auto rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-800">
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
  } else if (loneChild && typeof loneChild.type === "function" && !loneChild.props["aria-label"]) {
    // Custom controls (e.g. Select) can't use implicit <label> association;
    // give their button the field name as its accessible name.
    const labelText = required ? `${label} (required)` : label;
    control = cloneElement(children, { "aria-label": labelText });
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

/**
 * System-styled dropdown (replaces native <select>): the closed control
 * matches inputCls, and the open menu is a rounded-2xl shadow panel with a
 * selected check — instead of the OS-native popup. Drop-in compatible with
 * native selects: accepts <option> children and calls
 * onChange({ target: { value } }) exactly like a native select. The menu is
 * viewport-fixed, so it never clips inside cards/modals.
 */
export function Select({ value, onChange, children, className, disabled, id, "aria-label": ariaLabel }) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  const options = useMemo(
    () =>
      Children.toArray(children)
        .filter(isValidElement)
        .map((child) => ({
          value: child.props.value ?? (typeof child.props.children === "string" ? child.props.children : ""),
          label: child.props.children ?? child.props.value ?? "",
        })),
    [children]
  );
  const selected = options.find((opt) => String(opt.value) === String(value)) || options[0];

  const updatePosition = useCallback(() => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuMaxHeight = 264;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuMaxHeight + 48 && rect.top > spaceBelow;
    setMenuStyle({
      left: rect.left,
      width: rect.width,
      maxHeight: menuMaxHeight,
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
    });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    const onPointerDown = (event) => {
      if (buttonRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    const raf = requestAnimationFrame(() => {
      const target =
        menuRef.current?.querySelector('[data-selected="true"]') || menuRef.current?.querySelector('button[role="option"]');
      target?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open, updatePosition]);

  const toggle = () => {
    if (disabled) return;
    if (!open) updatePosition();
    setOpen((v) => !v);
  };

  const choose = (opt) => {
    onChange?.({ target: { value: opt.value } });
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onMenuKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const btns = [...(menuRef.current?.querySelectorAll('button[role="option"]') || [])];
      const idx = btns.indexOf(document.activeElement);
      const next = event.key === "ArrowDown" ? Math.min(idx + 1, btns.length - 1) : Math.max(idx - 1, 0);
      btns[next]?.focus();
    }
  };

  return (
    <div className={cx("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        id={id}
        disabled={disabled}
        onClick={toggle}
        onKeyDown={(event) => {
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !open) {
            event.preventDefault();
            updatePosition();
            setOpen(true);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={cx(
          inputCls,
          "flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60",
          open && "border-gray-600 ring-2 ring-macra-charcoal/25"
        )}
      >
        <span className={cx("truncate", !selected && "text-gray-500")}>{selected ? selected.label : "Select…"}</span>
        <ChevronDown size={16} className={cx("shrink-0 text-gray-500 transition", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && menuStyle ? (
        <div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel}
          style={menuStyle}
          onKeyDown={onMenuKeyDown}
          className="fixed z-[70] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-1.5 shadow-2xl"
        >
          {options.map((opt) => {
            const isSelected = String(opt.value) === String(value);
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-selected={isSelected || undefined}
                onClick={() => choose(opt)}
                className={cx(
                  `flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition ${FOCUS_RING}`,
                  isSelected ? "bg-gray-100 font-semibold text-gray-900" : "text-gray-700 hover:bg-gray-50"
                )}
              >
                <span className="flex-1 truncate">{opt.label}</span>
                {isSelected ? <Check size={16} className="shrink-0 text-macra-redDark" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="break-words text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-gray-600">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
