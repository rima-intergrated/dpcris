import { useEffect, useState } from "react";
import { Check, Copy, Mail, MessageCircle, MessageSquare } from "lucide-react";
import { btnGhost, btnPrimary, inputCls } from "./ui";
import { cx, dateTime } from "../utils/format";

/**
 * One-time link sharing panel used for user invites and password resets:
 * copy, email, WhatsApp and SMS, all pre-filled with the same secure link.
 * Malawi numbers typed in local format (0…) are normalised to 265….
 */
export default function ShareLinkPanel({ link, kindLabel, email, phone, expiresAt }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [link]);

  if (!link) return null;

  const message = `Hello${email ? ` ${email}` : ""}, here is your secure DPCRIS ${kindLabel.toLowerCase()} link (single-use${expiresAt ? `, expires ${new Date(expiresAt).toLocaleString()}` : ""}): ${link} Please do not share it with anyone else.`;
  const mailtoLink = `mailto:${email || ""}?subject=${encodeURIComponent(`Your DPCRIS ${kindLabel.toLowerCase()} link`)}&body=${encodeURIComponent(message)}`;
  const whatsappDigits = phone ? phone.replace(/\D/g, "").replace(/^0/, "265") : "";
  const whatsappLink = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(message)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
  const smsLink = `sms:${phone || ""}?&body=${encodeURIComponent(message)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-700">
        Send this secure, single-use link to <strong>{email}</strong>
        {phone ? (
          <>
            {" "}
            (or their phone <strong>{phone}</strong>)
          </>
        ) : null}
        {expiresAt ? (
          <>
            {" "}
            — it expires <strong>{dateTime(expiresAt)}</strong>
          </>
        ) : null}
        . Anyone holding the link can set the password, so share it only with the intended person. A link has
        also been queued to their email/SMS by the system.
      </p>
      <div className="flex items-start gap-2">
        <input
          className={cx(inputCls, "flex-1 text-xs")}
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
          aria-label={`${kindLabel} link`}
        />
        <button onClick={copyLink} className={btnPrimary}>
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={mailtoLink} className={btnGhost}>
          <Mail size={16} /> Email
        </a>
        <a href={whatsappLink} target="_blank" rel="noreferrer" className={btnGhost}>
          <MessageCircle size={16} /> WhatsApp
        </a>
        <a href={smsLink} className={btnGhost} aria-disabled={!phone}>
          <MessageSquare size={16} /> SMS{phone ? "" : " (no phone on file)"}
        </a>
      </div>
    </div>
  );
}
