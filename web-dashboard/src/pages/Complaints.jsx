import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Package,
  RefreshCw,
  Send,
  Upload,
} from "lucide-react";
import { api, apiErrorMessage, saveBlob } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateTime, mwk, num, prettyEnum } from "../utils/format";
import {
  Badge,
  btnGhost,
  btnPrimary,
  btnBlack,
  cardCls,
  ComplaintStatusBadge,
  ErrorBanner,
  Field,
  inputCls,
  PageHeader,
  ParcelStatusBadge,
  SlaBadge,
  Spinner,
  Select,
} from "../components/ui";

const STATUSES = ["OPEN", "UNDER_REVIEW", "ESCALATED", "RESOLVED", "CLOSED", "REJECTED"];

function EvidencePreview({ complaintId, evidence }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const isImage = String(evidence.mimeType || "").startsWith("image/");

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;
    if (!isImage) return undefined;
    (async () => {
      try {
        const blob = await api.getBlob(`/complaints/${complaintId}/evidence/${evidence._id}/download`);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [complaintId, evidence._id, isImage]);

  if (!isImage) return null;
  if (failed) return <p className="mt-2 text-xs text-gray-400">Image preview unavailable (file may not be stored on this server).</p>;
  if (!url) return <p className="mt-2 text-xs text-gray-400">Loading preview…</p>;
  return (
    <img
      src={url}
      alt={evidence.fileName}
      className="mt-2 max-h-56 rounded-lg border border-gray-200 object-contain"
    />
  );
}

export default function Complaints() {
  const { hasRole } = useAuth();
  const isMacra = hasRole("MACRA_ADMIN", "MACRA_OFFICER");
  const canManage = hasRole("MACRA_ADMIN", "MACRA_OFFICER", "OPERATOR_ADMIN");

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState({ status: "", category: "", operatorId: "", search: "" });
  const [operators, setOperators] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Detail forms
  const [statusForm, setStatusForm] = useState({ status: "", resolutionNotes: "" });
  const [messageForm, setMessageForm] = useState({ message: "", isInternal: false });
  const [busy, setBusy] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!isMacra) return;
    api.get("/operators", { limit: 100 }).then((d) => setOperators(d.data || [])).catch(() => {});
  }, [isMacra]);

  const load = useCallback(
    async (page = pagination.page) => {
      setLoading(true);
      setError("");
      try {
        const params = { page, limit: 20 };
        if (filters.status) params.status = filters.status;
        if (filters.category) params.category = filters.category;
        if (filters.operatorId) params.operatorId = filters.operatorId;
        if (filters.search.trim()) params.search = filters.search.trim();
        const data = await api.get("/complaints", params);
        setItems(data.data || []);
        setPagination(data.pagination);
      } catch (err) {
        setError(apiErrorMessage(err, "Failed to load complaints."));
      } finally {
        setLoading(false);
      }
    },
    [filters, pagination.page]
  );

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.status, filters.category, filters.operatorId]);

  const openDetail = useCallback(async (id) => {
    setSelectedId(id);
    setDetail(null);
    setDetailLoading(true);
    setError("");
    try {
      const data = await api.get(`/complaints/${id}`);
      setDetail(data);
      setStatusForm({
        status: data.complaint.status,
        resolutionNotes: data.complaint.resolutionNotes || "",
      });
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load complaint detail."));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const refreshDetail = async () => {
    if (selectedId) await openDetail(selectedId);
  };

  const saveStatus = async () => {
    setBusy("status");
    setError("");
    try {
      await api.patch(`/complaints/${selectedId}`, {
        status: statusForm.status,
        resolutionNotes: statusForm.resolutionNotes || undefined,
      });
      setNotice("Complaint status updated (audited).");
      await refreshDetail();
      await load(pagination.page);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to update complaint."));
    } finally {
      setBusy("");
    }
  };

  const sendMessage = async () => {
    if (!messageForm.message.trim()) return;
    setBusy("message");
    setError("");
    try {
      await api.post(`/complaints/${selectedId}/messages`, {
        message: messageForm.message.trim(),
        isInternal: messageForm.isInternal,
      });
      setMessageForm({ message: "", isInternal: false });
      await refreshDetail();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to send message."));
    } finally {
      setBusy("");
    }
  };

  const uploadEvidence = async (file) => {
    if (!file) return;
    setBusy("upload");
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      await api.upload(`/complaints/${selectedId}/evidence`, form);
      setNotice(`Evidence “${file.name}” uploaded.`);
      await refreshDetail();
    } catch (err) {
      setError(apiErrorMessage(err, "Evidence upload failed. Use an image, PDF or text file."));
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const downloadEvidence = async (evidence) => {
    setError("");
    try {
      const blob = await api.getBlob(`/complaints/${selectedId}/evidence/${evidence._id}/download`);
      saveBlob(blob, evidence.fileName);
    } catch (err) {
      setError(apiErrorMessage(err, "Evidence file is not available on the server (seed metadata may reference a missing file)."));
    }
  };

  const exportPack = async () => {
    setBusy("export");
    setError("");
    try {
      const blob = await api.getBlob(`/complaints/${selectedId}/evidence-pack`);
      saveBlob(blob, `evidence-pack-${detail.complaint.referenceNo}.json`);
      setNotice("Evidence pack exported (download audited).");
    } catch (err) {
      setError(apiErrorMessage(err, "Evidence pack export failed."));
    } finally {
      setBusy("");
    }
  };

  if (selectedId) {
    const complaint = detail?.complaint;
    const parcel = complaint?.parcelId && typeof complaint.parcelId === "object" ? complaint.parcelId : null;
    return (
      <>
        <button onClick={() => { setSelectedId(null); setDetail(null); }} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-macra-redDark hover:underline">
          <ArrowLeft size={16} /> Back to complaint queue
        </button>
        <ErrorBanner message={error} onRetry={refreshDetail} />
        {notice ? <p className="mb-4 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">{notice}</p> : null}
        {detailLoading || !complaint ? (
          <Spinner label="Loading complaint…" />
        ) : (
          <div className="space-y-4">
            <div className={cx(cardCls, "p-5")}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-bold text-gray-900">{complaint.referenceNo}</h1>
                    <ComplaintStatusBadge status={complaint.status} />
                    <Badge tone="outline">{prettyEnum(complaint.category)}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">
                    Lodged {dateTime(complaint.createdAt)} · Operator {complaint.operatorId?.code || "—"}
                    {complaint.resolvedAt ? ` · Resolved ${dateTime(complaint.resolvedAt)}` : ""}
                  </p>
                </div>
                <button onClick={exportPack} disabled={busy === "export"} className={btnBlack}>
                  <Download size={16} /> {busy === "export" ? "Preparing…" : "Export evidence pack"}
                </button>
              </div>
              <p className="mt-4 rounded-lg bg-gray-50 p-3 text-sm leading-relaxed text-gray-800">{complaint.description}</p>
              {complaint.resolutionNotes ? (
                <p className="mt-3 text-sm text-gray-700">
                  <strong className="text-gray-800">Resolution notes:</strong> {complaint.resolutionNotes}
                </p>
              ) : null}
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs font-semibold uppercase text-gray-400">Complainant</p>
                  <p className="mt-1 font-medium">{complaint.complainantName}</p>
                  <p className="text-gray-700">{complaint.complainantPhone}</p>
                  <p className="text-xs text-gray-400">{complaint.complainantEmail || "—"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-gray-400">Rating</p>
                  <p className="mt-1 text-sm font-medium text-gray-800">{complaint.rating ? `Rated ${complaint.rating}/5` : "—"}</p>
                  {complaint.ratingComment ? <p className="text-xs text-gray-600">{complaint.ratingComment}</p> : null}
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-gray-400">Linked parcel</p>
                  {parcel ? (
                    <>
                      <p className="mt-1 font-semibold text-macra-redDark">{parcel.trackingId}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <ParcelStatusBadge status={parcel.currentStatus} />
                        <SlaBadge status={parcel.slaStatus} />
                      </div>
                      <p className="mt-1 text-xs text-gray-600">
                        {parcel.originDistrict} → {parcel.destinationDistrict} · tariff {mwk(parcel.appliedTariffMwk)} · fee {mwk(parcel.regulatoryFeeMwk)}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-gray-600">No parcel linked</p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              {/* Evidence */}
              <div className={cx(cardCls, "p-5")}>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-gray-900">Evidence viewer ({detail.evidence?.length || 0})</h2>
                  {canManage ? (
                    <>
                      <input ref={fileRef} type="file" accept="image/*,application/pdf,text/plain" className="hidden" onChange={(e) => uploadEvidence(e.target.files?.[0])} />
                      <button onClick={() => fileRef.current?.click()} disabled={busy === "upload"} className={btnGhost}>
                        <Upload size={15} /> {busy === "upload" ? "Uploading…" : "Upload evidence"}
                      </button>
                    </>
                  ) : null}
                </div>
                <div className="mt-3 space-y-3">
                  {(detail.evidence || []).map((ev) => (
                    <div key={ev._id} className="rounded-lg border border-gray-200 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-gray-900">{ev.fileName}</p>
                          <p className="text-xs text-gray-600">
                            {ev.mimeType} · {num(ev.sizeBytes)} bytes · {dateTime(ev.createdAt)}
                          </p>
                          {ev.sha256 ? (
                            <p className="mt-0.5 break-all text-[11px] text-gray-400">SHA-256: {ev.sha256.slice(0, 24)}…</p>
                          ) : null}
                        </div>
                        <button onClick={() => downloadEvidence(ev)} className={btnGhost}>
                          <Eye size={15} /> Download
                        </button>
                      </div>
                      <EvidencePreview complaintId={selectedId} evidence={ev} />
                    </div>
                  ))}
                  {!detail.evidence?.length && <p className="text-sm text-gray-600">No evidence files attached yet.</p>}
                </div>
              </div>

              {/* Messages + status */}
              <div className="space-y-4">
                <div className={cx(cardCls, "p-5")}>
                  <h2 className="text-sm font-bold text-gray-900">Case messages</h2>
                  <ul className="mt-3 max-h-72 space-y-3 overflow-y-auto pr-1">
                    {(detail.messages || []).map((messageItem) => (
                      <li key={messageItem._id} className={cx("rounded-lg p-3 text-sm", messageItem.isInternal ? "bg-macra-red/10 text-gray-800" : "bg-gray-50")}>
                        <p className="text-xs font-semibold text-gray-600">
                          {prettyEnum(messageItem.authorRole || "User")}
                          {messageItem.isInternal ? " · Internal note" : ""} · {dateTime(messageItem.createdAt)}
                        </p>
                        <p className="mt-1 leading-relaxed">{messageItem.message}</p>
                      </li>
                    ))}
                    {!detail.messages?.length && <li className="text-sm text-gray-600">No messages yet.</li>}
                  </ul>
                  {canManage ? (
                    <div className="mt-4 space-y-2 border-t border-gray-100 pt-3">
                      <textarea
                        className={inputCls}
                        rows={3}
                        value={messageForm.message}
                        onChange={(e) => setMessageForm((currentFilters) => ({ ...currentFilters, message: e.target.value }))}
                        placeholder="Message to complainant / operator…"
                      />
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={messageForm.isInternal}
                            onChange={(e) => setMessageForm((currentFilters) => ({ ...currentFilters, isInternal: e.target.checked }))}
                            className="h-4 w-4 rounded border-gray-300 accent-macra-red"
                          />
                          Internal only
                        </label>
                        <button onClick={sendMessage} disabled={busy === "message" || !messageForm.message.trim()} className={btnPrimary}>
                          <Send size={15} /> Send
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {canManage ? (
                  <div className={cx(cardCls, "p-5")}>
                    <h2 className="text-sm font-bold text-gray-900">Case handling</h2>
                    <div className="mt-3 space-y-3">
                      <Field label="Status">
                        <Select value={statusForm.status} onChange={(e) => setStatusForm((currentFilters) => ({ ...currentFilters, status: e.target.value }))}>
                          {STATUSES.map((optionValue) => (
                            <option key={optionValue} value={optionValue}>{prettyEnum(optionValue)}</option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Resolution notes">
                        <textarea
                          className={inputCls}
                          rows={3}
                          value={statusForm.resolutionNotes}
                          onChange={(e) => setStatusForm((currentFilters) => ({ ...currentFilters, resolutionNotes: e.target.value }))}
                          placeholder="Outcome, refund, operator instruction…"
                        />
                      </Field>
                      <button onClick={saveStatus} disabled={busy === "status"} className={btnPrimary}>
                        {busy === "status" ? "Saving…" : "Save case update"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Complaints & Evidence"
        subtitle="Consumer complaint queue with linked parcels, case messaging, evidence files and audited evidence-pack exports."
        actions={
          <button onClick={() => load(pagination.page)} className={btnGhost} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />
      <ErrorBanner message={error} onRetry={() => load(pagination.page)} />
      {notice ? <p className="mb-4 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">{notice}</p> : null}

      <div className={cx(cardCls, "mb-4 flex flex-wrap items-end gap-3 p-4")}>
        <div className="w-full min-w-44 flex-1">
          <Field label="Search reference / name / phone">
            <input
              className={inputCls}
              value={filters.search}
              onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, search: e.target.value }))}
              placeholder="CMP-2026-…"
              onKeyDown={(e) => e.key === "Enter" && load(1)}
            />
          </Field>
        </div>
        <div className="w-full sm:w-44">
          <Field label="Status">
            <Select value={filters.status} onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, status: e.target.value }))}>
              <option value="">All statuses</option>
              {STATUSES.map((optionValue) => (
                <option key={optionValue} value={optionValue}>{prettyEnum(optionValue)}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="w-full sm:w-48">
          <Field label="Category">
            <Select value={filters.category} onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, category: e.target.value }))}>
              <option value="">All categories</option>
              {["DELAY", "LOSS", "DAMAGE", "OVERCHARGE", "MISCONDUCT", "OTHER"].map((optionValue) => (
                <option key={optionValue} value={optionValue}>{prettyEnum(optionValue)}</option>
              ))}
            </Select>
          </Field>
        </div>
        {isMacra ? (
          <div className="w-full sm:w-64">
            <Field label="Operator">
              <Select value={filters.operatorId} onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, operatorId: e.target.value }))}>
                <option value="">All operators</option>
                {operators.map((operatorOption) => (
                  <option key={operatorOption._id} value={operatorOption._id}>{operatorOption.code} — {operatorOption.name}</option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}
        <button onClick={() => load(1)} className={cx(btnGhost, "w-full shrink-0 justify-center sm:w-auto")}>
          Apply search
        </button>
      </div>

      {loading ? (
        <Spinner label="Loading complaints…" />
      ) : (
        <div className={cx(cardCls, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold">Complainant</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Parcel / Operator</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Lodged</th>
                </tr>
              </thead>
              <tbody>
                {items.map((complaintRow) => (
                  <tr
                    key={complaintRow._id}
                    className="cursor-pointer border-b border-gray-100 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-macra-charcoal"
                    tabIndex={0}
                    role="button"
                    aria-label={`Open complaint ${complaintRow.referenceNo}`}
                    onClick={() => openDetail(complaintRow._id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openDetail(complaintRow._id);
                      }
                    }}
                  >
                    <td className="px-4 py-3">
                      <span className="font-semibold text-gray-900">{complaintRow.referenceNo}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{complaintRow.complainantName}</span>
                      <span className="block text-xs text-gray-600">{complaintRow.complainantPhone}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="outline">{prettyEnum(complaintRow.category)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      <span className="inline-flex items-center gap-1">
                        <Package size={14} className="text-gray-400" />
                        {complaintRow.parcelId?.trackingId || "—"}
                      </span>
                      <span className="block text-xs text-gray-600">{complaintRow.operatorId?.code || "—"}</span>
                    </td>
                    <td className="px-4 py-3"><ComplaintStatusBadge status={complaintRow.status} /></td>
                    <td className="px-4 py-3 text-gray-600">{dateTime(complaintRow.createdAt)}</td>
                  </tr>
                ))}
                {!items.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-gray-600">
                      <FileText className="mx-auto mb-2 h-6 w-6 text-gray-400" aria-hidden="true" />
                      No complaints match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3 text-sm text-gray-700">
            <span>Page {pagination.page} of {pagination.totalPages} · {num(pagination.total)} complaints</span>
            <div className="flex gap-2">
              <button className={btnGhost} disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>
                <ChevronLeft size={16} /> Prev
              </button>
              <button className={btnGhost} disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>
                Next <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}


