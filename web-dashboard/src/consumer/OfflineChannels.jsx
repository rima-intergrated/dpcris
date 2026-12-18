import { MessageCircle, PhoneCall } from "lucide-react";

/**
 * No-data fallbacks (USSD / WhatsApp) for consumers whose data has run out.
 * The short code and WhatsApp number are deployment configuration
 * (VITE_USSD_CODE / VITE_WHATSAPP_NUMBER in web-dashboard/.env) — they are
 * rendered as tappable tel:/wa.me links only when configured, never invented.
 */
export const USSD_CODE = String(import.meta.env?.VITE_USSD_CODE || "").trim();
export const WHATSAPP_NUMBER = String(import.meta.env?.VITE_WHATSAPP_NUMBER || "").replace(/[^\d]/g, "");

export function hasOfflineChannels() {
  return Boolean(USSD_CODE || WHATSAPP_NUMBER);
}

export default function OfflineChannelsHelp({ className = "" }) {
  if (!hasOfflineChannels()) {
    return (
      <p className={className}>
        No data? Ask your courier operator for the DPCRIS USSD short code or WhatsApp number — tracking works
        without this website on the same parcel phone number.
      </p>
    );
  }
  return (
    <div className={className}>
      <p className="font-semibold text-gray-800">No data? Use USSD or WhatsApp instead</p>
      <p className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {USSD_CODE ? (
          <a
            href={`tel:${encodeURIComponent(USSD_CODE)}`}
            className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-macra-redDark underline underline-offset-2"
          >
            <PhoneCall className="h-4 w-4" aria-hidden="true" /> Dial {USSD_CODE}
          </a>
        ) : null}
        {WHATSAPP_NUMBER ? (
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Moni, I want to track my parcel. My tracking ID is ")}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-macra-redDark underline underline-offset-2"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp DPCRIS
          </a>
        ) : null}
      </p>
      <p className="text-xs text-gray-600">Same parcel phone + SMS code verification as this page.</p>
    </div>
  );
}
