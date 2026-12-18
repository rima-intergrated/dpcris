import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Paperclip, Star } from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { consumerApi } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import ConsumerAuthForm from "./ConsumerAuthForm";
import {
  btnGhost,
  btnPrimary,
  cardCls,
  ComplaintStatusBadge,
  EmptyState,
  ErrorBanner,
  Field,
  inputCls,
  labelCls,
  Notice,
  Spinner,
} from "../components/ui";
import { cx, prettyEnum } from "../utils/format";

const CATEGORIES = ["DELAY", "LOSS", "DAMAGE", "OVERCHARGE", "MISCONDUCT", "OTHER"];

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2";

function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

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
  const [evidenceFailed, setEvidenceFailed] = useState(false);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [mine, setMine] = useState([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [mineError, setMineError] = useState("");
  const [ratingBusyId, setRatingBusyId] = useState("");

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
    setLoadingMine(true);
    try {
      const data = await consumerApi.get("/complaints/mine?limit=20");
      setMine(data.data || []);
      setMineError("");
    } catch (err) {
      // Keep any already-loaded list; surface the failure instead of
      // pretending "no complaints yet".
      setMineError(apiErrorMessage(err, "Could not load your complaints. Check your connection and try again."));
    } finally {
      setLoadingMine(false);
    }
  }, []);

  useEffect(() => {
    if (user) loadMine();
  }, [user, loadMine]);

  const retryEvidenceUpload = async () => {
    if (!created || !evidenceFile) return;
    setEvidenceBusy(true);
    setError("");
    try {
      await consumerApi.uploadEvidence(created._id, evidenceFile);
      setEvidenceFailed(false);
      setEvidenceFile(null);
      setNotice(`Evidence added to complaint ${created.referenceNo}. MACRA/officer updates will appear here.`);
      await loadMine();
    } catch (err) {
      setError(apiErrorMessage(err, "Evidence upload still failing — the complaint itself is saved. You can retry or add evidence later from your account."));
    } finally {
      setEvidenceBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!description.trim()) {
      setError("Please describe what happened before submitting.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");

    // Step 1: create the complaint. Step 2 (separate): upload evidence.
    // Keeping them separate prevents a failed upload from tempting a
    // resubmit that would file a duplicate complaint.
    let complaint;
    try {
      const data = await consumerApi.post("/complaints", {
        trackingId: trackingId.trim() || undefined,
        complainantName,
        complainantPhone,
        category,
        description: description.trim(),
      });
      complaint = data.complaint;
      setCreated(complaint);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not lodge the complaint."));
      setBusy(false);
      return;
    }

    if (evidenceFile) {
      try {
        await consumerApi.uploadEvidence(complaint._id, evidenceFile);
        setEvidenceFailed(false);
        setEvidenceFile(null);
        setNotice(`Complaint ${complaint.referenceNo} lodged with evidence. MACRA/officer updates will appear here.`);
      } catch {
        setEvidenceFailed(true);
        setNotice(
          `Complaint ${complaint.referenceNo} is saved. The evidence file did not upload — use “Retry evidence upload” below (your complaint will not be sent twice).`
        );
        await loadMine();
        setBusy(false);
        return;
      }
    } else {
      setNotice(`Complaint ${complaint.referenceNo} lodged. Reference saved below.`);
    }
    setEvidenceFile(null);
    setDescription("");
    await loadMine();
    setBusy(false);
  };

  const rate = async (complaintId, stars) => {
    if (ratingBusyId) return;
    setRatingBusyId(complaintId);
    setError("");
    try {
      await consumerApi.post(`/complaints/${complaintId}/rating`, { rating: stars });
      await loadMine();
    } catch (err) {
      setError(apiErrorMessage(err, "Rating failed."));
    } finally {
      setRatingBusyId("");
    }
  };

  if (!user) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-extrabold text-gray-900">Complaints</h2>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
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
        <p className="mt-1 text-sm leading-relaxed text-gray-600">
          Lodge a formal complaint with photo/document evidence. You&apos;ll receive a reference number immediately.
        </p>
      </div>

      <ErrorBanner message={error} />
      <Notice>{notice || null}</Notice>

      <form onSubmit={submit} className={cx(cardCls, "space-y-3 p-4 sm:p-5")}>
        <Field label="Tracking ID (optional)" id="complaint-tracking-id">
          <input
            className={cx(inputCls, "uppercase")}
            value={trackingId}
            onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
            placeholder="MW-MPS-2026-…"
            autoCapitalize="characters"
            autoComplete="off"
          />
        </Field>
        <Field label="Category" required>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setCategory(option)}
                aria-pressed={category === option}
                className={cx(
                  `inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset transition ${FOCUS_RING}`,
                  category === option ? "bg-macra-redDark text-white ring-macra-redDark" : "bg-white text-gray-700 ring-gray-300 hover:ring-macra-charcoal"
                )}
              >
                {prettyEnum(option)}
              </button>
            ))}
          </div>
        </Field>
        <Field
          label="What happened?"
          id="complaint-description"
          required
          hint="Be specific: dates, branch or operator, and what you expected to happen."
        >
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
          <Field label="Your name" id="complaint-name" required>
            <input className={inputCls} value={complainantName} onChange={(e) => setComplainantName(e.target.value)} required autoComplete="name" />
          </Field>
          <Field label="Your phone" id="complaint-phone" required>
            <input className={inputCls} type="tel" inputMode="tel" value={complainantPhone} onChange={(e) => setComplainantPhone(e.target.value)} required autoComplete="tel" />
          </Field>
        </div>
        <div>
          <span className={labelCls} id="complaint-evidence-label">Evidence — photo, PDF or text file (optional)</span>
          <label
            htmlFor="complaint-evidence-input"
            className={cx(btnGhost, "w-full cursor-pointer justify-center focus-within:outline-none focus-within:ring-2 focus-within:ring-macra-charcoal focus-within:ring-offset-2")}
          >
            <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">
              {evidenceFile ? `Attached: ${evidenceFile.name} (${formatFileSize(evidenceFile.size)})` : "Attach evidence"}
            </span>
            <input
              id="complaint-evidence-input"
              type="file"
              accept="image/*,.pdf,.txt"
              className="sr-only"
              aria-describedby="complaint-evidence-label"
              onChange={(e) => { setEvidenceFile(e.target.files?.[0] || null); setEvidenceFailed(false); }}
            />
          </label>
          <p className="mt-1 text-xs leading-relaxed text-gray-600">Images/PDF up to the server limit. On mobile this opens your camera/gallery.</p>
          {evidenceFile ? (
            <button
              type="button"
              className={`mt-1 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-macra-redDark underline underline-offset-2 ${FOCUS_RING}`}
              onClick={() => { setEvidenceFile(null); setEvidenceFailed(false); }}
            >
              Remove file
            </button>
          ) : null}
        </div>
        <button type="submit" disabled={busy} className={cx(btnPrimary, "w-full justify-center")}>
          {busy ? "Submitting…" : "Lodge complaint"}
        </button>
        {created ? (
          <p className="text-sm font-bold text-gray-900" role="status">Reference: {created.referenceNo}</p>
        ) : null}
        {created && evidenceFailed && evidenceFile ? (
          <button type="button" onClick={retryEvidenceUpload} disabled={evidenceBusy} className={cx(btnGhost, "w-full justify-center")}>
            {evidenceBusy ? "Uploading evidence…" : "Retry evidence upload"}
          </button>
        ) : null}
      </form>

      <h3 className="text-base font-extrabold text-gray-900">My complaints</h3>
      <ErrorBanner message={mineError} onRetry={loadMine} />
      {loadingMine && !mine.length ? (
        <Spinner label="Loading your complaints…" />
      ) : mine.length ? (
        mine.map((complaintRow) => (
          <article key={complaintRow._id} className={cx(cardCls, "space-y-1.5 p-4 sm:p-5")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-extrabold text-gray-900">{complaintRow.referenceNo}</p>
              <ComplaintStatusBadge status={complaintRow.status} />
            </div>
            <p className="text-xs text-gray-600">
              {prettyEnum(complaintRow.category)} · {new Date(complaintRow.createdAt).toLocaleDateString("en-GB")}
              {complaintRow.operatorId?.code ? ` · ${complaintRow.operatorId.code}` : ""}
            </p>
            <p className="text-sm text-gray-800">{complaintRow.description}</p>
            {complaintRow.resolutionNotes ? (
              <p className="text-sm text-gray-800">Outcome: {complaintRow.resolutionNotes}</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-1 pt-1">
              <span className="mr-1 text-sm text-gray-600">Rate handling:</span>
              {[1, 2, 3, 4, 5].map((starValue) => (
                <button
                  key={starValue}
                  type="button"
                  aria-label={`Rate handling ${starValue} star${starValue === 1 ? "" : "s"}`}
                  disabled={ratingBusyId === complaintRow._id}
                  onClick={() => rate(complaintRow._id, starValue)}
                  className={cx(
                    `inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal disabled:opacity-60 ${FOCUS_RING}`,
                    starValue <= (complaintRow.rating || 0) ? "text-macra-red" : "text-gray-500"
                  )}
                >
                  <Star className="h-6 w-6" fill={starValue <= (complaintRow.rating || 0) ? "currentColor" : "none"} strokeWidth={1.75} aria-hidden="true" />
                </button>
              ))}
              {complaintRow.rating ? <span className="text-sm text-gray-700">{complaintRow.rating}/5</span> : null}
            </div>
          </article>
        ))
      ) : !mineError ? (
        <EmptyState
          title="No complaints yet"
          hint="Complaints you lodge with this account will appear here. Use your account phone so they are easy to find."
        />
      ) : null}
    </div>
  );
}
