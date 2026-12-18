import { useCallback, useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Building2,
  ClipboardList,
  FileText,
  FileWarning,
  Gauge,
  KeyRound,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  PackageSearch,
  ScrollText,
  Search,
  ShieldAlert,
  Tags,
  Timer,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { cx, prettyEnum, timeAgo } from "../utils/format";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2";

const NAV = [
  { to: "/", label: "Command Overview", icon: Gauge, end: true },
  { to: "/operators", label: "Operators & Licences", icon: Building2 },
  { to: "/users", label: "Users & Access", icon: Users, permission: "users:read" },
  { to: "/roles", label: "Roles & Permissions", icon: KeyRound, permission: "roles:read" },
  { to: "/operator-applications", label: "Operator Applications", icon: ClipboardList, permission: "operators:applicationsRead" },
  { to: "/parcels", label: "Parcels", icon: Package },
  { to: "/guardrails", label: "AI Guardrails", icon: ShieldAlert, badgeKey: "openGuardrails" },
  { to: "/complaints", label: "Complaints & Evidence", icon: FileText, badgeKey: "openComplaints" },
  { to: "/tariffs", label: "Tariffs", icon: Tags },
  { to: "/service-standards", label: "Service Standards", icon: Timer },
  { to: "/audit", label: "Audit Log", icon: ScrollText },
];

const NOTIF_KIND = {
  GUARDRAIL: { icon: ShieldAlert, cls: "bg-red-50 text-red-700" },
  COMPLAINT: { icon: FileWarning, cls: "bg-amber-50 text-amber-700" },
  APPLICATION: { icon: ClipboardList, cls: "bg-sky-50 text-sky-700" },
  SYSTEM: { icon: Bell, cls: "bg-gray-100 text-gray-700" },
};

/** Notification centre panel (bell dropdown): list, unread filter, mark-all-read, click-through. */
function NotificationPanel({ onClose, onNavigate, unreadCount, onCountChange }) {
  const [items, setItems] = useState([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.get(`/notifications?limit=20${unreadOnly ? "&unreadOnly=true" : ""}`);
      setItems(data.data || []);
      if (typeof data.unreadCount === "number") onCountChange(data.unreadCount);
    } catch {
      setError("Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, onCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const markAllRead = async () => {
    try {
      await api.post("/notifications/read-all");
    } catch {
      /* panel state still updates optimistically below */
    }
    const now = new Date().toISOString();
    setItems((current) => current.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    onCountChange(0);
  };

  const openItem = async (item) => {
    if (!item.readAt) {
      try {
        await api.patch(`/notifications/${item._id}/read`);
      } catch {
        /* navigation still proceeds */
      }
      setItems((current) => current.map((n) => (n._id === item._id ? { ...n, readAt: new Date().toISOString() } : n)));
      onCountChange(Math.max(0, unreadCount - 1));
    }
    onClose();
    if (item.link) onNavigate(item.link);
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-label="Notifications"
        className="absolute right-0 top-[calc(100%+10px)] z-50 w-[min(380px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-white text-left shadow-2xl ring-1 ring-gray-200"
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            Notifications
            {unreadCount > 0 ? (
              <span className="rounded-full bg-macra-redDark px-2 py-0.5 text-[11px] font-bold text-white">{unreadCount}</span>
            ) : null}
          </h2>
          <div className="flex items-center">
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
              className={cx("inline-flex min-h-11 items-center rounded-xl px-2 text-xs font-semibold text-macra-redDark hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50", FOCUS_RING)}
            >
              Mark all read
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className={cx("inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100", FOCUS_RING)}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="px-4 pb-2">
          <div className="inline-flex rounded-full bg-gray-100 p-1" role="group" aria-label="Filter notifications">
            {[
              { label: "All", value: false },
              { label: "Unread", value: true },
            ].map((tab) => (
              <button
                key={tab.label}
                type="button"
                aria-pressed={unreadOnly === tab.value}
                onClick={() => setUnreadOnly(tab.value)}
                className={cx(
                  `inline-flex min-h-10 items-center rounded-full px-4 text-sm transition ${FOCUS_RING}`,
                  unreadOnly === tab.value ? "bg-white font-semibold text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[55vh] overflow-y-auto border-t border-gray-100">
          {loading ? (
            <p className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-gray-600" role="status">
              <Loader2 size={16} className="animate-spin text-macra-red" aria-hidden="true" /> Loading notifications…
            </p>
          ) : error ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-gray-700" role="alert">{error}</p>
              <button type="button" onClick={load} className={cx("mt-2 inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-macra-redDark underline underline-offset-2", FOCUS_RING)}>
                Retry
              </button>
            </div>
          ) : !items.length ? (
            <div className="px-4 py-10 text-center">
              <Bell size={28} className="mx-auto text-gray-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-gray-800">{unreadOnly ? "You're all caught up" : "No notifications yet"}</p>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                {unreadOnly ? "There are no unread notifications." : "Guardrails, complaints and operator applications will appear here."}
              </p>
            </div>
          ) : (
            items.map((item) => {
              const kind = NOTIF_KIND[item.type] || NOTIF_KIND.SYSTEM;
              const Icon = kind.icon;
              const unread = !item.readAt;
              return (
                <button
                  key={item._id}
                  type="button"
                  onClick={() => openItem(item)}
                  className={cx(
                    "flex w-full gap-3 border-b border-gray-100 px-4 py-3 text-left transition last:border-0 hover:bg-gray-50",
                    FOCUS_RING,
                    unread && "bg-gray-50/70"
                  )}
                >
                  <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", kind.cls)} aria-hidden="true">
                    <Icon size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cx("truncate text-sm", unread ? "font-bold text-gray-900" : "font-semibold text-gray-700")}>{item.title}</span>
                      <span className="shrink-0 text-[11px] text-gray-500">{timeAgo(item.createdAt)}</span>
                    </span>
                    {item.body ? <span className="mt-0.5 line-clamp-2 block text-sm leading-snug text-gray-600">{item.body}</span> : null}
                  </span>
                  {unread ? (
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-macra-redDark" aria-hidden="true">
                      <span className="sr-only">(unread)</span>
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>

        <p className="border-t border-gray-100 bg-gray-50 px-4 py-2.5 text-center text-[11px] leading-relaxed text-gray-600">
          Guardrails, complaints and applications notify here instantly. Click a notification to open it.
        </p>
      </div>
    </>
  );
}

export default function Layout() {
  const { user, logout, canPermission } = useAuth();
  const visibleNav = NAV.filter((item) => !item.permission || canPermission(item.permission));
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [badges, setBadges] = useState({});
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);

  // Magnific-style command palette: Cmd/Ctrl+K (or the top search pill) opens
  // a filterable jump-to list over the sections this role can see.
  const paletteItems = useMemo(() => {
    const items = [
      ...visibleNav.map((item) => ({
        label: item.label,
        to: item.to,
        icon: item.icon,
        hint: "Command Centre",
        badge: item.badgeKey ? badges[item.badgeKey] || 0 : 0,
      })),
      { label: "Track a parcel — Consumer portal", to: "/consumer/track", icon: PackageSearch, hint: "Consumer PWA", badge: 0 },
      { label: "Ask the tracking assistant", to: "/consumer/assistant", icon: MessageCircle, hint: "Consumer PWA", badge: 0 },
    ];
    const q = paletteQuery.trim().toLowerCase();
    return q ? items.filter((item) => item.label.toLowerCase().includes(q)) : items;
  }, [visibleNav, badges, paletteQuery]);

  useEffect(() => {
    setPaletteIndex(0);
  }, [paletteQuery, paletteOpen]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const openPalette = () => {
    setPaletteQuery("");
    setPaletteOpen(true);
  };

  const selectPaletteItem = (item) => {
    if (!item) return;
    setPaletteOpen(false);
    setOpen(false);
    navigate(item.to);
  };

  const initials = (user?.fullName || "?")
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const currentLabel =
    [...visibleNav]
      .filter((item) => !item.end)
      .sort((a, b) => b.to.length - a.to.length)
      .find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))?.label ||
    "Command Overview";

  useEffect(() => {
    if (!open && !panelOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        setPanelOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, panelOpen]);

  useEffect(() => {
    let cancelled = false;
    const loadBadges = async () => {
      try {
        const summary = await api.get("/dashboard/summary", { days: 30 });
        if (!cancelled) {
          setBadges({
            openGuardrails: summary.kpis?.openGuardrails || 0,
            openComplaints: summary.kpis?.openComplaints || 0,
          });
        }
      } catch {
        /* badges are decorative */
      }
      try {
        const count = await api.get("/notifications/unread-count");
        if (!cancelled) setUnreadCount(count.count || 0);
      } catch {
        /* unread badge is decorative */
      }
    };
    loadBadges();
    const t = setInterval(loadBadges, 30000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-macra-red text-lg font-extrabold text-white" aria-hidden="true">
          D
        </span>
        <div>
          <p className="text-sm font-bold leading-tight text-white">DPCRIS</p>
          <p className="text-[11px] leading-tight text-gray-300">MACRA Command Centre</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Primary">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const badge = item.badgeKey ? badges[item.badgeKey] : 0;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              aria-current={undefined}
              className={({ isActive }) =>
                cx(
                  `flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${FOCUS_RING}`,
                  isActive
                    ? "bg-macra-redDark text-white shadow"
                    : "text-gray-200 hover:bg-white/10 hover:text-white"
                )
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span className="flex-1">{item.label}</span>
              {badge > 0 ? (
                <span
                  className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-macra-redDark ring-1 ring-white/40"
                  aria-label={`${badge} open`}
                >
                  {badge}
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>
      <div className="border-t border-white/15 px-5 py-4">
        <p className="truncate text-sm font-semibold text-white" title={user?.fullName}>{user?.fullName}</p>
        <p className="truncate text-xs text-gray-300" title={user?.email}>{user?.email}</p>
        <span className="mt-2 inline-block rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-gray-200 ring-1 ring-inset ring-white/15">
          {prettyEnum(user?.role)}
        </span>
        <button
          onClick={handleLogout}
          className={`mt-3 flex min-h-11 w-full items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-sm font-medium text-white transition hover:bg-macra-redDark ${FOCUS_RING}`}
        >
          <LogOut size={16} aria-hidden="true" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-macra-redDark focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-white/10 bg-macra-charcoal lg:block">{navContent}</aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-gray-900/60" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-white/10 bg-macra-charcoal shadow-2xl">
            <button
              onClick={() => setOpen(false)}
              className={`absolute right-2 top-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-white hover:bg-white/10 ${FOCUS_RING}`}
              aria-label="Close menu"
            >
              <X size={20} aria-hidden="true" />
            </button>
            {navContent}
          </aside>
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-white/10 bg-macra-charcoal px-3 sm:gap-3 sm:px-4">
          <button
            onClick={() => setOpen(true)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10 lg:hidden ${FOCUS_RING}`}
            aria-label="Open menu"
            aria-expanded={open}
            aria-haspopup="true"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-sm font-bold leading-tight text-white">{currentLabel}</p>
            <p className="truncate text-[11px] leading-tight text-gray-300">DPCRIS · MACRA Malawi</p>
          </div>
          <button
            type="button"
            onClick={openPalette}
            aria-haspopup="dialog"
            className={`ml-auto hidden min-h-11 w-full max-w-md flex-1 items-center gap-2 rounded-full bg-white/10 px-4 text-sm text-gray-300 transition hover:bg-white/15 sm:flex ${FOCUS_RING}`}
          >
            <Search size={16} aria-hidden="true" className="shrink-0" />
            <span className="flex-1 truncate text-left">Search or jump to…</span>
            <kbd className="hidden shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-gray-200 lg:inline-block">⌘K</kbd>
          </button>
          <button
            type="button"
            onClick={openPalette}
            aria-label="Search or jump to"
            className={`ml-auto inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/15 sm:hidden ${FOCUS_RING}`}
          >
            <Search size={18} aria-hidden="true" />
          </button>
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setPanelOpen((v) => !v)}
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
              aria-haspopup="dialog"
              aria-expanded={panelOpen}
              className={`relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10 ${FOCUS_RING}`}
            >
              <Bell size={20} aria-hidden="true" />
              {unreadCount > 0 ? (
                <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-macra-redDark px-1 text-[11px] font-bold text-white ring-2 ring-macra-charcoal">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </button>
            {panelOpen ? (
              <NotificationPanel
                onClose={() => setPanelOpen(false)}
                onNavigate={(link) => navigate(link)}
                unreadCount={unreadCount}
                onCountChange={setUnreadCount}
              />
            ) : null}
          </div>
          <span
            className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-macra-redDark text-sm font-bold text-white md:inline-flex"
            title={user?.fullName || undefined}
            aria-hidden="true"
          >
            {initials}
          </span>
        </header>
        <main id="main-content" tabIndex={-1} aria-label="Main content" className="mx-auto w-full max-w-7xl px-4 py-6 outline-none sm:px-6">
          <Outlet />
        </main>
        <footer className="px-6 pb-8 text-center text-xs leading-relaxed text-gray-600">
          DPCRIS prototype · Data Protection Act, 2024 (Malawi) · Access is role-based and audited
        </footer>
      </div>

      {paletteOpen ? (
        <div
          className="fixed inset-0 z-50 bg-gray-900/60 px-4 pt-16 sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Search or jump to"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="mx-auto w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-gray-200 px-4">
              <Search size={18} className="shrink-0 text-gray-500" aria-hidden="true" />
              <input
                autoFocus
                value={paletteQuery}
                onChange={(event) => setPaletteQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setPaletteOpen(false);
                  else if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setPaletteIndex((idx) => Math.min(idx + 1, paletteItems.length - 1));
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setPaletteIndex((idx) => Math.max(idx - 1, 0));
                  } else if (event.key === "Enter") {
                    event.preventDefault();
                    selectPaletteItem(paletteItems[paletteIndex]);
                  }
                }}
                placeholder="Search sections or jump to…"
                aria-label="Search sections or jump to"
                className="min-h-14 flex-1 bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-500"
              />
              <kbd className="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-600">ESC</kbd>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-2" role="listbox" aria-label="Destinations">
              {paletteItems.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === paletteIndex;
                return (
                  <button
                    key={`${item.to}-${item.label}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setPaletteIndex(idx)}
                    onClick={() => selectPaletteItem(item)}
                    className={cx(
                      "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition",
                      active ? "bg-gray-100" : "hover:bg-gray-50"
                    )}
                  >
                    <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", active ? "bg-macra-charcoal text-white" : "bg-gray-100 text-gray-700")} aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{item.label}</span>
                      <span className="block text-xs text-gray-600">{item.hint}</span>
                    </span>
                    {item.badge > 0 ? (
                      <span className="shrink-0 rounded-full bg-macra-redDark px-2 py-0.5 text-[11px] font-bold text-white">{item.badge}</span>
                    ) : null}
                  </button>
                );
              })}
              {!paletteItems.length ? (
                <p className="px-3 py-6 text-center text-sm text-gray-600">No sections match “{paletteQuery}”.</p>
              ) : null}
            </div>
            <div className="border-t border-gray-200 bg-gray-50 px-4 py-2.5 text-xs text-gray-600">
              ↑↓ to navigate · Enter to open · Esc to close
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
