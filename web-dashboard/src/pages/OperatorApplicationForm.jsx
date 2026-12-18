import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { btnPrimary, cardCls, Field, inputCls } from "../components/ui";
import { cx, dateTime, prettyEnum } from "../utils/format";

const INITIAL_FORM = {
  name: "",
  tradingName: "",
  proposedCode: "",
  licenseNumber: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  district: "",
  address: "",
  licensingReference: "",
  notes: "",
  declarationAccepted: false,
};

/**
 * Public operator-application intake. Submitting creates NO operator tenant
 * and NO login — MACRA officers review the application, and only an approved
 * application converted by a MACRA administrator provisions the operator.
 */
export default function OperatorApplicationForm() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(null); // { reference, status }
  const [trackForm, setTrackForm] = useState({ reference: "", email: "" });
  const [tracked, setTracked] = useState(null);
  const [trackError, setTrackError] = useState("");
  const [trackingBusy, setTrackingBusy] = useState(false);

  const setFormField = (fieldName) => (event) =>
    setForm((currentForm) => ({
      ...currentForm,
      [fieldName]: event.target.type === "checkbox" ? event.target.checked : event.target.value,
    }));

  const setTrackField = (fieldName) => (event) =>
    setTrackForm((currentForm) => ({ ...currentForm, [fieldName]: event.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body = {
        name: form.name.trim(),
        tradingName: form.tradingName.trim() || undefined,
        proposedCode: form.proposedCode.trim().toUpperCase() || undefined,
        licenseNumber: form.licenseNumber.trim() || undefined,
        contactName: form.contactName.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        district: form.district.trim() || undefined,
        address: form.address.trim() || undefined,
        licensingReference: form.licensingReference.trim() || undefined,
        notes: form.notes.trim() || undefined,
        declarationAccepted: form.declarationAccepted,
      };
      const data = await api.post("/operator-applications", body);
      setSubmitted(data.application);
      setTrackForm({ reference: data.application.reference, email: form.contactEmail.trim() });
    } catch (err) {
      setError(apiErrorMessage(err, "Could not submit your application. Please check the details and try again."));
    } finally {
      setBusy(false);
    }
  };

  const onTrack = async (e) => {
    e.preventDefault();
    setTrackError("");
    setTracked(null);
    setTrackingBusy(true);
    try {
      const data = await api.get("/operator-applications/track", {
        reference: trackForm.reference.trim(),
        email: trackForm.email.trim(),
      });
      setTracked(data.application);
    } catch (err) {
      setTrackError(apiErrorMessage(err, "No application found for that reference and email."));
    } finally {
      setTrackingBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-macra-charcoal px-4 py-10">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-macra-red text-2xl font-extrabold text-white" aria-hidden="true">
            D
          </span>
          <h1 className="mt-4 text-2xl font-bold text-white">Apply to operate in Malawi</h1>
          <p className="mt-1 text-sm text-gray-300">
            Digital Postal and Courier Regulatory Information System · MACRA Malawi
          </p>
        </div>

        {submitted ? (
          <div className={cx(cardCls, "p-6 text-center")}>
            <h2 className="text-lg font-bold text-gray-900">Application received</h2>
            <p className="mt-2 text-sm text-gray-700">
              Your reference number is <strong className="text-macra-redDark">{submitted.reference}</strong>. Save it —
              you will need it together with your contact email to track your application.
            </p>
            <p className="mt-2 text-sm text-gray-600">
              MACRA will review your details against your licence records. Submitting this form does not create an
              operator account or authorise parcel operations; if approved, MACRA will set up your operator account
              and send you a secure invite link.
            </p>
            <button onClick={() => { setSubmitted(null); setForm(INITIAL_FORM); }} className={cx(btnPrimary, "mt-4 px-4 py-2")}>
              Submit another application
            </button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className={cx(cardCls, "space-y-4 p-6")}>
            <h2 className="text-base font-bold text-gray-900">Operator application</h2>
            <p className="text-sm text-gray-600">
              For companies seeking registration as a postal/courier operator regulated by MACRA. Fields marked
              required must be completed. The operator code you propose is confirmed by MACRA — it becomes the
              prefix on your tracking IDs, so choose something short and distinctive.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Legal company name *">
                <input className={inputCls} value={form.name} onChange={setFormField("name")} required placeholder="e.g. Zambezi Logistics Ltd" />
              </Field>
              <Field label="Trading name">
                <input className={inputCls} value={form.tradingName} onChange={setFormField("tradingName")} placeholder="e.g. Zambezi Couriers" />
              </Field>
              <Field label="Proposed operator code">
                <input className={inputCls} value={form.proposedCode} onChange={setFormField("proposedCode")} placeholder="e.g. ZBL (2-10 letters/digits)" maxLength={10} />
              </Field>
              <Field label="Licence number (if issued)">
                <input className={inputCls} value={form.licenseNumber} onChange={setFormField("licenseNumber")} placeholder="e.g. MACRA-COUR-099" />
              </Field>
              <Field label="Contact person *">
                <input className={inputCls} value={form.contactName} onChange={setFormField("contactName")} required placeholder="Full name" />
              </Field>
              <Field label="District">
                <input className={inputCls} value={form.district} onChange={setFormField("district")} placeholder="e.g. Lilongwe" />
              </Field>
              <Field label="Contact email *">
                <input className={inputCls} type="email" value={form.contactEmail} onChange={setFormField("contactEmail")} required placeholder="ops@yourcompany.mw" />
              </Field>
              <Field label="Contact phone *">
                <input className={inputCls} value={form.contactPhone} onChange={setFormField("contactPhone")} required placeholder="+265 …" />
              </Field>
            </div>

            <Field label="Address">
              <input className={inputCls} value={form.address} onChange={setFormField("address")} placeholder="Head office / depot address" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="MACRA licensing reference (if any)">
                <input className={inputCls} value={form.licensingReference} onChange={setFormField("licensingReference")} placeholder="From your licence application" />
              </Field>
              <Field label="Anything else we should know">
                <input className={inputCls} value={form.notes} onChange={setFormField("notes")} placeholder="Optional notes" maxLength={500} />
              </Field>
            </div>

            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={form.declarationAccepted} onChange={setFormField("declarationAccepted")} className="mt-1" />
              <span>
                I confirm the information above is accurate and that our licence documents have been, or will be,
                submitted to MACRA through its licensing process. I understand this application alone does not
                authorise operations.
              </span>
            </label>

            {error ? (
              <p className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{error}</p>
            ) : null}
            <button type="submit" disabled={busy || !form.declarationAccepted} className={cx(btnPrimary, "w-full justify-center py-2.5")}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Submit application
            </button>
          </form>
        )}

        <form onSubmit={onTrack} className={cx(cardCls, "mt-6 space-y-4 p-6")}>
          <h2 className="text-base font-bold text-gray-900">Track your application</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Reference number">
              <input className={inputCls} value={trackForm.reference} onChange={setTrackField("reference")} required placeholder="APP-2026-000001" />
            </Field>
            <Field label="Contact email used">
              <input className={inputCls} type="email" value={trackForm.email} onChange={setTrackField("email")} required />
            </Field>
          </div>
          {tracked ? (
            <div className="rounded-lg border border-gray-300 bg-gray-100 px-3 py-2 text-sm text-gray-800">
              <strong>{tracked.reference}</strong> — {prettyEnum(tracked.status)}
              {tracked.decisionReason ? <> · Reason: {tracked.decisionReason}</> : null}
              {tracked.converted ? ". Your operator account has been set up — check your email for the invite link." : null}
              <span className="block text-xs text-gray-500">Submitted {dateTime(tracked.submittedAt)}</span>
            </div>
          ) : null}
          {trackError ? (
            <p className="rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{trackError}</p>
          ) : null}
          <button type="submit" disabled={trackingBusy} className={cx(btnPrimary, "justify-center px-4 py-2")}>
            {trackingBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Check status
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-gray-500">
          Already an operator or MACRA officer?{" "}
          <Link to="/login" className="font-semibold text-macra-redDark underline">Sign in to the Command Centre</Link>
        </p>
      </div>
    </div>
  );
}
