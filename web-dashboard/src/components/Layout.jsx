import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  ClipboardList,
  FileText,
  Gauge,
  LogOut,
  Menu,
  Package,
  ScrollText,
  ShieldAlert,
  Tags,
  Timer,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { cx, prettyEnum } from "../utils/format";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-redDark focus-visible:ring-offset-2";

const NAV = [
  { to: "/", label: "Command Overview", icon: Gauge, end: true },
  { to: "/operators", label: "Operators & Licences", icon: Building2 },
  { to: "/users", label: "Users & Access", icon: Users, permission: "users:read" },
  { to: "/operator-applications", label: "Operator Applications", icon: ClipboardList, permission: "operators:applicationsRead" },
  { to: "/parcels", label: "Parcels", icon: Package },
  { to: "/guardrails", label: "AI Guardrails", icon: ShieldAlert, badgeKey: "openGuardrails" },
  { to: "/complaints", label: "Complaints & Evidence", icon: FileText, badgeKey: "openComplaints" },
  { to: "/tariffs", label: "Tariffs", icon: Tags },
  { to: "/service-standards", label: "Service Standards", icon: Timer },
  { to: "/audit", label: "Audit Log", icon: ScrollText },
];

export default function Layout() {
  const { user, logout, canPermission } = useAuth();
  const visibleNav = NAV.filter((item) => !item.permission || canPermission(item.permission));
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [badges, setBadges] = useState({});

  const currentLabel =
    [...visibleNav]
      .filter((item) => !item.end)
      .sort((a, b) => b.to.length - a.to.length)
      .find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))?.label ||
    "Command Overview";

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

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
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r-4 border-macra-red bg-macra-charcoal lg:block">{navContent}</aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-gray-900/60" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r-4 border-macra-red bg-macra-charcoal shadow-2xl">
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
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b-2 border-macra-red bg-macra-charcoal px-3 py-2 lg:hidden">
          <button
            onClick={() => setOpen(true)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-white hover:bg-white/10 ${FOCUS_RING}`}
            aria-label="Open menu"
            aria-expanded={open}
            aria-haspopup="true"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-white">{currentLabel}</p>
            <p className="truncate text-[11px] leading-tight text-gray-300">DPCRIS · MACRA Malawi</p>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} aria-label="Main content" className="mx-auto w-full max-w-7xl px-4 py-6 outline-none sm:px-6">
          <Outlet />
        </main>
        <footer className="px-6 pb-8 text-center text-xs leading-relaxed text-gray-600">
          DPCRIS prototype · Data Protection Act, 2024 (Malawi) · Access is role-based and audited
        </footer>
      </div>
    </div>
  );
}
