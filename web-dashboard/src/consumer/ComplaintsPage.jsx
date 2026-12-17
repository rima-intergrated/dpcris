import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Paperclip } from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { consumerApi } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import ConsumerAuthForm from "./ConsumerAuthForm";
import {
  btnGhost,
  btnPrimary,
  cardCls,
  ComplaintStatusBadge,
  ErrorBanner,
  Field,
  inputCls,
} from "../components/ui";
import { cx, prettyEnum } from "../utils/format";

const CATEGORIES = ["DELAY", "LOSS", "DAMAGE", "OVERCHARGE", "MISCONDUCT", "OTHER"];

/**
 * Consumer complaints (PWA port of mobile-consumer ComplaintScreen):
 * account required (server enforces CONSUMER audience + own-phone scoping),
 * photo/PDF evidence upload, own-complaints list, handling rating.
 */
export default function ComplaintsPage() {
  const { user, setUser } = useOutletContext();
  const [searchParams] = useSearchParams();
  const [trackingId, setTrackingId] = useState(() => String(searchParams.get("trackingId") || "").toUpperCase());
  const [category, setCategory] = useState("DELAY");
  const [description, setDescription] = useState("");
  const [complainantName, setComplainantName] = useState("");
  const [complainantPhone, setComplainantPhone] = useState("");
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [created, setCreated] = useState(null);
  const [mine, setMine] = useState([]);

  useEffect(() => {
    const initial = String(searchParams.get("trackingId") || "").toUpperCase();
    if (initial) setTrackingId(initial);
  }, [searchParams]);

  useEffect(() => {
    if (user) {
      setComplainantName((current) => current || user.fullName || "");
      setComplainantPhone((current) => current || user.phone || "");
    }
  }, [user]);

  const loadMine = useCallback(async () => {
    try {
      const data = await consumerApi.get("/complaints/mine?limit=20");
      setMine(data.data || []);
    } catch {
      setMine([]);
    }
  }, []);

  useEffect(() => {
    if (user) loadMine();
  }, [user, loadMine]);

  const submit = async (e) => {
    e.preventDefault();
    if (!description.trim()) {
      setError("Please describe the problem.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await consumerApi.post("/complaints", {
        trackingId: trackingId.trim() || undefined,
        complainantName,
        complainantPhone,
        category,
        description: description.trim(),
      });
      const complaint = data.complaint;
      setCreated(complaint);
      if (evidenceFile) {
        await consumerApi.uploadEvidence(complaint._id, evidenceFile);
        setNotice(`Complaint ${complaint.referenceNo} lodged with evidence. MACRA/officer updates will appear here.`);
      } else {
        setNotice(`Complaint ${complaint.referenceNo} lodged. Reference saved below.`);
      }
      setEvidenceFile(null);
      setDescription("");
      await loadMine();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not lodge the complaint."));
    } finally {
      setBusy(false);
    }
  };

  const rate = async (complaintId, stars) => {
    try {
      await consumerApi.post(`/complaints/${complaintId}/rating`, { rating: stars });
      await loadMine();
    } catch (err) {
      setError(apiErrorMessage(err, "Rating failed."));
    }
  };

  if (!user) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-extrabold text-gray-900">Complaints</h2>
          <p className="mt-1 text-sm text-gray-500">
            Sign in (or register) to lodge a formal complaint and follow it here. You&apos;ll receive a reference number immediately. Madandaulo.
          </p>
        </div>
        <ConsumerAuthForm onLoggedIn={setUser} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-gray-900">Complaints</h2>
        <p className="mt-1 text-sm text-gray-500">
          Lodge a formal complaint with photo/document evidence. You&apos;ll receive a reference number immediately.
        </p>
      </div>

      <ErrorBanner message={error} />
      {notice ? (
        <p className="rounded-lg border border-gray-300 bg-gray-100 px-3 py-2 text-sm text-gray-800">{notice}</p>
      ) : null}

      <form onSubmit={submit} className={cx(cardCls, "space-y-3 p-5")}>
        <Field label="Tracking ID (optional)">
          <input
            className={cx(inputCls, "uppercase")}
            value={trackingId}
            onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
            placeholder="MW-MPS-2026-…"
          />
        </Field>
        <Field label="Category">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setCategory(option)}
                aria-pressed={category === option}
                className={cx(
                  "rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition",
                  category === option ? "bg-macra-red text-white ring-macra-red" : "bg-white text-gray-600 ring-gray-300 hover:ring-macra-red"
                )}
              >
                {prettyEnum(option)}
              </button>
            ))}
          </div>
        </Field>
        <Field label="What happened?">
          <textarea
            className={inputCls}
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Parcel due Tuesday, still not arrived in Blantyre on Friday…"
            required
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Your name">
            <input className={inputCls} value={complainantName} onChange={(e) => setComplainantName(e.target.value)} required autoComplete="name" />
          </Field>
          <Field label="Your phone">
            <input className={inputCls} type="tel" value={complainantPhone} onChange={(e) => setComplainantPhone(e.target.value)} required autoComplete="tel" />
          </Field>
        </div>
        <Field label="Evidence — photo, PDF or text file (optional)" hint="Images/PDF up to the server limit. On mobile this opens your camera/gallery.">
          <label className={cx(btnGhost, "w-full cursor-pointer justify-center")}>
            <Paperclip className="h-4 w-4" />
            {evidenceFile ? `Attached: ${evidenceFile.name}` : "Attach evidence"}
            <input
              type="file"
              accept="image/*,.pdf,.txt"
              className="hidden"
              onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
            />
          </label>
        </Field>
        <button type="submit" disabled={busy} className={cx(btnPrimary, "w-full justify-center py-2.5")}>
          {busy ? "Submitting…" : "Lodge complaint"}
        </button>
        {created ? (
          <p className="text-sm font-bold text-gray-900">Reference: {created.referenceNo}</p>
        ) : null}
      </form>

      <h3 className="text-base font-extrabold text-gray-900">My complaints</h3>
      {mine.map((complaintRow) => (
        <article key={complaintRow._id} className={cx(cardCls, "space-y-1.5 p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-extrabold text-gray-900">{complaintRow.referenceNo}</p>
            <ComplaintStatusBadge status={complaintRow.status} />
          </div>
          <p className="text-xs text-gray-500">
            {prettyEnum(complaintRow.category)} · {new Date(complaintRow.createdAt).toLocaleDateString("en-GB")}
            {complaintRow.operatorId?.code ? ` · ${complaintRow.operatorId.code}` : ""}
          </p>
          <p className="text-sm text-gray-800">{complaintRow.description}</p>
          {complaintRow.resolutionNotes ? (
            <p className="text-sm text-gray-800">Outcome: {complaintRow.resolutionNotes}</p>
          ) : null}
          <div className="flex items-center gap-1 pt-1">
            <span className="mr-1 text-xs text-gray-500">Rate handling:</span>
            {[1, 2, 3, 4, 5].map((starValue) => (
              <button
                key={starValue}
                type="button"
                aria-label={`Rate handling ${starValue} star${starValue === 1 ? "" : "s"}`}
                onClick={() => rate(complaintRow._id, starValue)}
                className={cx("text-2xl leading-none", starValue <= (complaintRow.rating || 0) ? "text-macra-red" : "text-gray-300")}
              >
                ★
              </button>
            ))}
          </div>
        </article>
      ))}
      {!mine.length ? (
        <div className={cx(cardCls, "p-5 text-sm text-gray-500")}>
          No complaints yet. Use your account phone so they appear here.
        </div>
      ) : null}
    </div>
  );
}
