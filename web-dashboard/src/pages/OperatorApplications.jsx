import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateTime, prettyEnum } from "../utils/format";
import {
  Badge,
  btnDanger,
  btnGhost,
  btnPrimary,
  cardCls,
  ErrorBanner,
  Field,
  inputCls,
  Modal,
  PageHeader,
  Spinner,
  Select,
} from "../components/ui";
import ShareLinkPanel from "../components/ShareLinkPanel";

const STATUS_TONES = {
  SUBMITTED: "warning",
  UNDER_REVIEW: "info",
  APPROVED: "success",
  REJECTED: "danger",
  CONVERTED: "graySoft",
};

const TERMINAL = ["REJECTED", "CONVERTED"];

export default function OperatorApplications() {
  const { hasRole } = useAuth();
  const isMacraAdmin = hasRole("MACRA_ADMIN");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [decisionBusy, setDecisionBusy] = useState(false);

  const [convertFor, setConvertFor] = useState(null);
  const [convertForm, setConvertForm] = useState(null);
  const [convertError, setConvertError] = useState("");
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertResult, setConvertResult] = useState(null); // { operator, inviteLink, inviteExpiresAt, admin }

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page: 1, limit: 100 };
      if (statusFilter) params.status = statusFilter;
      const data = await api.get("/operator-applications", params);
      setRows(data.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load operator applications."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const submitDecision = async (status) => {
    if (!selected) return;
    if (status === "REJECTED" && !decisionReason.trim()) {
      setError("A reason is required when rejecting an application.");
      return;
    }
    setDecisionBusy(true);
    setError("");
    try {
      const data = await api.patch(`/operator-applications/${selected._id}/status`, {
        status,
        decisionReason: decisionReason.trim() || undefined,
      });
      setSelected(data.application);
      setDecisionReason("");
      setNotice(`Application ${data.application.reference} is now ${prettyEnum(data.application.status)}. The applicant has been notified.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to update the application."));
    } finally {
      setDecisionBusy(false);
    }
  };

  const openConvert = (application) => {
    setConvertError("");
    setConvertResult(null);
    setConvertForm({
      code: application.proposedCode || "",
      name: application.name,
      tradingName: application.tradingName || "",
      licenseNumber: application.licenseNumber || "",
      licenseStatus: "PENDING",
      licenseIssuedAt: "",
      licenseExpiresAt: "",
      contactEmail: application.contactEmail,
      contactPhone: application.contactPhone,
      district: application.district || "",
      address: application.address || "",
      adminFullName: application.contactName,
      adminEmail: application.contactEmail,
      adminPhone: application.contactPhone,
    });
    setConvertFor(application);
  };

  const setConvertField = (fieldName) => (event) =>
    setConvertForm((currentForm) => ({
      ...currentForm,
      [fieldName]: fieldName === "code" ? event.target.value.toUpperCase() : event.target.value,
    }));

  const submitConvert = async () => {
    if (!convertFor || !convertForm) return;
    setConvertError("");
    if (convertForm.licenseStatus === "VALID" && !convertForm.licenseExpiresAt) {
      setConvertError("A licence expiry date is required when the licence status is VALID.");
      return;
    }
    setConvertBusy(true);
    try {
      const body = {
        code: convertForm.code.trim(),
        name: convertForm.name.trim() || undefined,
        tradingName: convertForm.tradingName.trim() || undefined,
        licenseNumber: convertForm.licenseNumber.trim(),
        licenseStatus: convertForm.licenseStatus,
        licenseIssuedAt: convertForm.licenseIssuedAt || undefined,
        licenseExpiresAt: convertForm.licenseExpiresAt || undefined,
        contactEmail: convertForm.contactEmail.trim() || undefined,
        contactPhone: convertForm.contactPhone.trim() || undefined,
        district: convertForm.district.trim() || undefined,
        address: convertForm.address.trim() || undefined,
        adminFullName: convertForm.adminFullName.trim(),
        adminEmail: convertForm.adminEmail.trim(),
        adminPhone: convertForm.adminPhone.trim() || undefined,
      };
      const data = await api.post(`/operator-applications/${convertFor._id}/convert`, body);
      setConvertResult(data);
      setSelected(data.application);
      await load();
    } catch (err) {
      setConvertError(apiErrorMessage(err, "Failed to convert this application."));
    } finally {
      setConvertBusy(false);
    }
  };

  const closeConvert = () => {
    setConvertFor(null);
    setConvertResult(null);
    setConvertForm(null);
  };

  return (
    <>
      <PageHeader
        title="Operator Applications"
        subtitle="Applications from companies seeking to operate. Approval means the licence is verified enough to convert — only a MACRA administrator converting an application (or direct registration) creates a live operator tenant."
        actions={
          <button onClick={load} className={btnGhost} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={load} />
      {notice ? (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">{notice}</p>
      ) : null}

      <div className={cx(cardCls, "mb-4 p-4")}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-44">
            <Field label="Status">
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">All statuses</option>
                <option>SUBMITTED</option>
                <option>UNDER_REVIEW</option>
                <option>APPROVED</option>
                <option>REJECTED</option>
                <option>CONVERTED</option>
              </Select>
            </Field>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-gray-600">
          Applicants can track their own application at <strong>/operator-application</strong> using their reference number and contact email.
        </p>
      </div>

      {loading ? (
        <Spinner label="Loading applications…" />
      ) : (
        <div className={cx(cardCls, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold">Company</th>
                  <th className="px-4 py-3 font-semibold">Proposed code / licence</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((applicationRow) => (
                  <tr
                    key={applicationRow._id}
                    className="cursor-pointer border-b border-gray-100 hover:bg-gray-50"
                    onClick={() => { setSelected(applicationRow); setDecisionReason(""); }}
                  >
                    <td className="px-4 py-3 font-semibold text-gray-900">{applicationRow.reference}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-gray-900">{applicationRow.name}</span>
                      {applicationRow.tradingName ? <span className="block text-xs text-gray-500">{applicationRow.tradingName}</span> : null}
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {applicationRow.proposedCode || "—"}
                      <span className="block text-xs text-gray-400">{applicationRow.licenseNumber || "No licence number supplied"}</span>
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {applicationRow.contactName}
                      <span className="block text-xs text-gray-400">{applicationRow.contactEmail} · {applicationRow.contactPhone}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONES[applicationRow.status] || "muted"}>{prettyEnum(applicationRow.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{dateTime(applicationRow.createdAt)}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-gray-600">
                      No applications match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Application ${selected.reference}` : "Application"}
        wide
        footer={
          <>
            <button onClick={() => setSelected(null)} className={btnGhost}>Close</button>
            {selected?.status === "APPROVED" && isMacraAdmin ? (
              <button onClick={() => openConvert(selected)} className={btnPrimary}>
                Create operator from application
              </button>
            ) : null}
          </>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase text-gray-400">Company</p>
                <p className="mt-1 font-medium text-gray-900">{selected.name}</p>
                <p className="text-xs text-gray-600">{selected.tradingName || "—"} · {selected.district || "—"}</p>
                <p className="text-xs text-gray-600">{selected.address || "—"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-gray-400">Contact & licence</p>
                <p className="mt-1 text-xs text-gray-700">{selected.contactName} · {selected.contactEmail} · {selected.contactPhone}</p>
                <p className="text-xs text-gray-600">
                  Proposed code: {selected.proposedCode || "—"} · Licence: {selected.licenseNumber || "—"}
                </p>
                <p className="text-xs text-gray-600">Licensing reference: {selected.licensingReference || "—"}</p>
                {selected.notes ? <p className="text-xs text-gray-600">Notes: {selected.notes}</p> : null}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge tone={STATUS_TONES[selected.status] || "muted"}>{prettyEnum(selected.status)}</Badge>
              <span className="text-xs text-gray-500">Submitted {dateTime(selected.createdAt)}</span>
              {selected.decisionReason ? <span className="text-xs text-gray-500">· “{selected.decisionReason}”</span> : null}
            </div>

            {!TERMINAL.includes(selected.status) ? (
              <div className="space-y-3 border-t border-gray-200 pt-4">
                <Field label="Decision reason (required to reject)">
                  <input
                    className={inputCls}
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder="e.g. Licence documents verified against MACRA register"
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {selected.status === "SUBMITTED" ? (
                    <button onClick={() => submitDecision("UNDER_REVIEW")} className={btnGhost} disabled={decisionBusy}>
                      Start review
                    </button>
                  ) : null}
                  <button onClick={() => submitDecision("APPROVED")} className={btnPrimary} disabled={decisionBusy}>
                    Approve
                  </button>
                  <button onClick={() => submitDecision("REJECTED")} className={btnDanger} disabled={decisionBusy}>
                    Reject
                  </button>
                  {selected.status === "APPROVED" && !isMacraAdmin ? (
                    <span className="self-center text-xs text-gray-500">Conversion to a live operator is done by a MACRA administrator.</span>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="border-t border-gray-200 pt-3 text-sm text-gray-500">
                {selected.status === "CONVERTED"
                  ? "This application has been converted into a live operator tenant."
                  : "This application was rejected and is closed."}
              </p>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(convertFor)}
        onClose={closeConvert}
        title={convertResult ? "Operator created" : "Create operator from application"}
        wide
        footer={
          convertResult ? (
            <button onClick={closeConvert} className={btnPrimary}>Done</button>
          ) : (
            <>
              <button onClick={closeConvert} className={btnGhost}>Cancel</button>
              <button onClick={submitConvert} className={btnPrimary} disabled={convertBusy}>
                {convertBusy ? "Creating…" : "Create operator & invite admin"}
              </button>
            </>
          )
        }
      >
        {convertError ? (
          <p className="mb-4 rounded-lg border border-gray-300 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{convertError}</p>
        ) : null}
        {convertResult ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-700">
              Operator <strong>{convertResult.operator.code}</strong> ({convertResult.operator.name}) is live with
              licence status <strong>{prettyEnum(convertResult.operator.licenseStatus)}</strong>. Share the invite
              link with its first administrator — their account stays pending until they set a password.
            </p>
            <ShareLinkPanel
              link={convertResult.inviteLink}
              kindLabel="Invite"
              email={convertResult.operatorAdmin.email}
              phone={convertResult.operatorAdmin.phone}
              expiresAt={convertResult.inviteExpiresAt}
            />
          </div>
        ) : convertForm ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Confirm the final operator record for application <strong>{convertFor?.reference}</strong>. The code and
              licence number below become the immutable tenant identifiers.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Operator code *">
                <input className={inputCls} value={convertForm.code} onChange={setConvertField("code")} maxLength={10} />
              </Field>
              <Field label="Legal name">
                <input className={inputCls} value={convertForm.name} onChange={setConvertField("name")} />
              </Field>
              <Field label="Trading name">
                <input className={inputCls} value={convertForm.tradingName} onChange={setConvertField("tradingName")} />
              </Field>
              <Field label="Licence number *">
                <input className={inputCls} value={convertForm.licenseNumber} onChange={setConvertField("licenseNumber")} />
              </Field>
              <Field label="Licence status">
                <Select value={convertForm.licenseStatus} onChange={setConvertField("licenseStatus")}>
                  <option>PENDING</option>
                  <option>VALID</option>
                  <option>EXPIRED</option>
                  <option>SUSPENDED</option>
                </Select>
              </Field>
              <Field label="District">
                <input className={inputCls} value={convertForm.district} onChange={setConvertField("district")} />
              </Field>
              <Field label="Licence issued">
                <input className={inputCls} type="date" value={convertForm.licenseIssuedAt} onChange={setConvertField("licenseIssuedAt")} />
              </Field>
              <Field label="Licence expires">
                <input className={inputCls} type="date" value={convertForm.licenseExpiresAt} onChange={setConvertField("licenseExpiresAt")} />
              </Field>
              <Field label="Contact email">
                <input className={inputCls} type="email" value={convertForm.contactEmail} onChange={setConvertField("contactEmail")} />
              </Field>
              <Field label="Contact phone">
                <input className={inputCls} value={convertForm.contactPhone} onChange={setConvertField("contactPhone")} />
              </Field>
            </div>
            <div className="border-t border-gray-200 pt-3">
              <p className="mb-3 text-sm font-semibold text-gray-900">First operator administrator (invited by link)</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Admin full name *">
                  <input className={inputCls} value={convertForm.adminFullName} onChange={setConvertField("adminFullName")} />
                </Field>
                <Field label="Admin phone">
                  <input className={inputCls} value={convertForm.adminPhone} onChange={setConvertField("adminPhone")} />
                </Field>
              </div>
              <Field label="Admin email *">
                <input className={inputCls} type="email" value={convertForm.adminEmail} onChange={setConvertField("adminEmail")} />
              </Field>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
