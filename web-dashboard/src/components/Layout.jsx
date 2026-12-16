import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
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
  const [open, setOpen] = useState(false);
  const [badges, setBadges] = useState({});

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
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-macra-red text-lg font-black text-white">
          D
        </span>
        <div>
          <p className="text-sm font-bold leading-tight text-gray-900">DPCRIS</p>
          <p className="text-[11px] leading-tight text-gray-500">MACRA Command Centre</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const badge = item.badgeKey ? badges[item.badgeKey] : 0;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cx(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                  isActive
                    ? "bg-macra-red text-white shadow"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                )
              }
            >
              <Icon className="h-4.5 w-4.5 shrink-0" size={18} />
              <span className="flex-1">{item.label}</span>
              {badge > 0 ? (
                <span className="rounded-full bg-macra-red px-2 py-0.5 text-[11px] font-bold text-white ring-1 ring-white">
                  {badge}
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>
      <div className="border-t border-gray-200 px-5 py-4">
        <p className="truncate text-sm font-semibold text-gray-900">{user?.fullName}</p>
        <p className="truncate text-xs text-gray-500">{user?.email}</p>
        <span className="mt-2 inline-block rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-gray-700">
          {prettyEnum(user?.role)}
        </span>
        <button
          onClick={handleLogout}
          className="mt-3 flex w-full items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 transition hover:bg-gray-50"
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-gray-200 bg-white lg:block">{navContent}</aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-gray-900/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-2xl">
            <button
              onClick={() => setOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-gray-700 hover:bg-gray-100"
              aria-label="Close menu"
            >
              <X size={20} />
            </button>
            {navContent}
          </aside>
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-gray-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-gray-900 hover:bg-gray-100" aria-label="Open menu">
            <Menu size={20} />
          </button>
          <div>
            <p className="text-sm font-bold leading-tight text-gray-900">DPCRIS Command Centre</p>
            <p className="text-[11px] leading-tight text-gray-600">Malawi Communications Regulatory Authority</p>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
          <Outlet />
        </main>
        <footer className="px-6 pb-8 text-center text-xs text-gray-400">
          DPCRIS prototype · Data Protection Act, 2024 (Malawi) · Access is role-based and audited
        </footer>
      </div>
    </div>
  );
}
