import { useMemo, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { LogOut, MessageCircle, PackageSearch, ScrollText, UserRound } from "lucide-react";
import { clearConsumerSession, consumerLogout, getStoredConsumerUser } from "../services/consumerApi";
import { cx } from "../utils/format";

const TABS = [
  { to: "/consumer/track", label: "Track", icon: PackageSearch },
  { to: "/consumer/assistant", label: "Assistant", icon: MessageCircle },
  { to: "/consumer/complaints", label: "Complaints", icon: ScrollText },
  { to: "/consumer/account", label: "Account", icon: UserRound },
];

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
    <div className="flex min-h-screen flex-col bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 pb-3 pt-5">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-macra-red text-xl font-black text-white">
              D
            </span>
            <div>
              <h1 className="text-base font-extrabold leading-tight text-gray-900 sm:text-lg">DPCRIS Consumer</h1>
              <p className="text-xs text-gray-500">
                {user ? <>Karibu, {firstName} · {user.email}</> : "MACRA Malawi · Moni / Welcome"}
              </p>
            </div>
          </div>
          {user ? (
            <button
              onClick={signOut}
              className="inline-flex items-center gap-1 text-xs font-semibold text-macra-redDark hover:underline"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          ) : null}
        </div>
        <nav className="mx-auto flex w-full max-w-3xl gap-1 px-4" aria-label="Consumer sections">
          {TABS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cx(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-t-lg px-2 py-2.5 text-sm font-semibold transition",
                  isActive
                    ? "bg-gray-50 text-macra-redDark shadow-[inset_0_-2px_0_0_#FE0002]"
                    : "text-gray-500 hover:text-gray-800"
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-5">
        <Outlet context={outletContext} />
      </main>

      <footer className="border-t border-gray-200 bg-white px-4 py-3 text-center text-xs text-gray-500">
        Tracking · Kutsatira phukusi — also available by USSD (dial the DPCRIS short code) and WhatsApp.
        MACRA officer? <a className="font-semibold text-macra-redDark underline" href="/login">Command Centre sign-in</a>
      </footer>
    </div>
  );
}
