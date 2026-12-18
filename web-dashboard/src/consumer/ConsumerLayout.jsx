import { useMemo, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { LogOut, MessageCircle, PackageSearch, ScrollText, UserRound } from "lucide-react";
import { clearConsumerSession, consumerLogout, getStoredConsumerUser } from "../services/consumerApi";
import { cx } from "../utils/format";
import OfflineChannelsHelp from "./OfflineChannels";

const TABS = [
  { to: "/consumer/track", label: "Track", icon: PackageSearch },
  { to: "/consumer/assistant", label: "Assistant", icon: MessageCircle },
  { to: "/consumer/complaints", label: "Complaints", icon: ScrollText },
  { to: "/consumer/account", label: "Account", icon: UserRound },
];

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2";

/**
 * Consumer PWA shell (replaces the mobile-consumer Expo app): public parcel
 * tracking + chatbot need no account; complaints use a consumer-audience
 * session stored separately from the Command Centre session.
 */
export default function ConsumerLayout() {
  const [user, setUser] = useState(() => getStoredConsumerUser());

  const outletContext = useMemo(() => ({ user, setUser }), [user]);
  const firstName = user?.fullName?.split(" ")[0];

  const signOut = async () => {
    if (user) await consumerLogout();
    else clearConsumerSession();
    setUser(null);
  };

  return (
    <div className="flex min-h-screen flex-col bg-gray-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-macra-redDark focus:shadow-lg"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-20 border-b border-white/10 bg-macra-charcoal shadow-[0_2px_10px_rgba(33,33,33,0.25)]">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 pb-4 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-macra-red text-xl font-extrabold text-white" aria-hidden="true">
              D
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold leading-tight text-white sm:text-lg">DPCRIS Consumer</h1>
              <p className="truncate text-xs text-gray-300" title={user?.email || undefined}>
                {user ? <>Karibu, {firstName} · {user.email}</> : "MACRA Malawi · Moni / Welcome"}
              </p>
            </div>
          </div>
          {user ? (
            <button
              onClick={signOut}
              className={`-mr-1 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold text-white hover:bg-white/10 ${FOCUS_RING}`}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
            </button>
          ) : null}
        </div>
      </header>

      <main id="main-content" tabIndex={-1} aria-label="Main content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-5 outline-none">
        <Outlet context={outletContext} />
      </main>

      <footer className="border-t border-gray-300 bg-gray-100 px-4 pt-4 text-center text-sm leading-relaxed text-gray-600">
        <OfflineChannelsHelp />
        <p className="mt-2 text-xs text-gray-600">
          Tracking · Kutsatira phukusi — MACRA officer?{" "}
          <a className={`inline-flex min-h-11 items-center rounded px-1 font-semibold text-macra-redDark underline ${FOCUS_RING}`} href="/login">
            Command Centre sign-in
          </a>
        </p>
      </footer>
      {/* Spacer so page-end content clears the floating tab bar */}
      <div className="h-24 shrink-0" aria-hidden="true" />

      {/* Floating pill tab bar (Magnific-style mobile shell) */}
      <nav
        aria-label="Consumer sections"
        className="fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-3"
      >
        <div className="flex w-full max-w-xl gap-1 rounded-full bg-macra-charcoal p-1.5 shadow-2xl ring-1 ring-white/10">
          {TABS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cx(
                  `flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 text-[11px] font-semibold transition ${FOCUS_RING}`,
                  isActive ? "bg-white/10 font-bold text-white" : "text-gray-300 hover:bg-white/5 hover:text-white"
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap leading-none">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
