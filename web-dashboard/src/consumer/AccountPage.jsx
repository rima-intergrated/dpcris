import { useOutletContext } from "react-router-dom";
import { LogOut } from "lucide-react";
import { consumerLogout } from "../services/consumerApi";
import ConsumerAuthForm from "./ConsumerAuthForm";
import { btnGhost, cardCls } from "../components/ui";
import { cx, prettyEnum } from "../utils/format";

export default function AccountPage() {
  const { user, setUser } = useOutletContext();

  if (!user) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-extrabold text-gray-900">Your account</h2>
          <p className="mt-1 text-sm text-gray-500">
            An account is only needed for complaints. Tracking and the assistant work without one.
          </p>
        </div>
        <ConsumerAuthForm onLoggedIn={setUser} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-extrabold text-gray-900">Your account</h2>
      <div className={cx(cardCls, "space-y-2 p-5")}>
        <p className="font-extrabold text-gray-900">{user.fullName}</p>
        <p className="text-sm text-gray-600">{user.email}</p>
        {user.phone ? <p className="text-sm text-gray-600">{user.phone}</p> : null}
        <p className="text-xs uppercase tracking-wide text-gray-500">{prettyEnum(user.role)}</p>
        <button
          type="button"
          className={cx(btnGhost, "mt-2 justify-center")}
          onClick={async () => {
            await consumerLogout();
            setUser(null);
          }}
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
      <p className="text-sm leading-relaxed text-gray-500">
        Your complaints, consent choices and ratings are tied to this account&apos;s phone number.
        Parcel tracking verification (OTP) is separate and works for sender and receiver numbers on the parcel.
      </p>
    </div>
  );
}
