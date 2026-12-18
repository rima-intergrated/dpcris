import { Fragment, useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateOnly, mwkCompact, num, pct } from "../utils/format";
import {
  btnGhost,
  btnPrimary,
  cardCls,
  ErrorBanner,
  Field,
  inputCls,
  LicenseBadge,
  Modal,
  PageHeader,
  Spinner,
} from "../components/ui";
import ShareLinkPanel from "../components/ShareLinkPanel";

const EMPTY_OPERATOR_FORM = {
  code: "",
  name: "",
  tradingName: "",
  licenseNumber: "",
  licenseStatus: "PENDING",
  licenseIssuedAt: "",
  licenseExpiresAt: "",
  contactEmail: "",
  contactPhone: "",
  district: "",
  address: "",
};

const EMPTY_ADMIN_FORM = { fullName: "", email: "", phone: "" };

export default function Operators() {
  const { hasRole } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [licenseFilter, setLicenseFilter] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(null);
  const [detail, setDetail] = useState(null);
  const [readiness, setReadiness] = useState(null);
  const [syncing, setSyncing] = useState(false);
  // Registration wizard (MACRA_ADMIN): 1 operator+licence, 2 first admin invite, 3 share link
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardBusy, setWizardBusy] = useState(false);
  const [wizardError, setWizardError] = useState("");
  const [operatorForm, setOperatorForm] = useState(EMPTY_OPERATOR_FORM);
  const [adminForm, setAdminForm] = useState(EMPTY_ADMIN_FORM);
  const [createdOperator, setCreatedOperator] = useState(null);
  const [inviteInfo, setInviteInfo] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [summary, operatorsData] = await Promise.all([
        api.get("/dashboard/summary", { days: 30 }),
        api.get("/operators", { limit: 100 }).catch(() => null),
      ]);
      const performanceRows = summary.operatorPerformance || [];
      if (operatorsData?.data?.length) {
        // Merge the raw register (includes newly provisioned operators with no
        // parcels yet) with performance aggregates by operator id.
        const performanceById = Object.fromEntries(
          performanceRows.map((performanceRow) => [String(performanceRow.operatorId), performanceRow])
        );
        setRows(
          operatorsData.data.map((operatorRow) => {
            const performance = performanceById[String(operatorRow._id)] || {};
            return {
              operatorId: String(operatorRow._id),
              code: operatorRow.code,
              name: operatorRow.name,
              tradingName: operatorRow.tradingName,
              licenseNumber: operatorRow.licenseNumber,
              licenseStatus: operatorRow.licenseStatus,
              licenseExpiresAt: operatorRow.licenseExpiresAt,
              totalParcels: performance.totalParcels || 0,
              delivered: performance.delivered || 0,
              slaComplianceRate: performance.slaComplianceRate ?? null,
              onTime: performance.onTime || 0,
              atRisk: performance.atRisk || 0,
              delayed: performance.delayed || 0,
              tariffMwk: performance.tariffMwk || 0,
              regulatoryFeeMwk: performance.regulatoryFeeMwk || 0,
              openComplaints: performance.openComplaints || 0,
              openGuardrails: performance.openGuardrails || 0,
            };
          })
        );
      } else {
        setRows(performanceRows);
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load operator compliance data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const fetchReadiness = async (operatorId) => {
    try {
      const [adminsData, agentsData, tariffsData, slaData] = await Promise.all([
        api.get("/users", { role: "OPERATOR_ADMIN", operatorId, limit: 100 }).catch(() => null),
        api.get("/users", { role: "FIELD_AGENT", operatorId, status: "ACTIVE", limit: 100 }).catch(() => null),
        api.get("/tariffs", { limit: 100, isActive: true }).catch(() => null),
        api.get("/service-standards", { limit: 100, isActive: true }).catch(() => null),
      ]);
      const ownOrNational = (row) => !row.operatorId || String(row.operatorId) === String(operatorId);
      return {
        admins: adminsData?.data || [],
        activeFieldAgents: agentsData?.data?.length || 0,
        tariffs: (tariffsData?.data || []).filter(ownOrNational).length,
        serviceStandards: (slaData?.data || []).filter(ownOrNational).length,
      };
    } catch {
      return null;
    }
  };

  const toggleDetail = async (operatorRow) => {
    if (expanded === operatorRow.operatorId) {
      setExpanded(null);
      setDetail(null);
      setReadiness(null);
      return;
    }
    setExpanded(operatorRow.operatorId);
    setDetail(null);
    setReadiness(null);
    try {
      const data = await api.get(`/operators/${operatorRow.operatorId}`);
      setDetail(data.operator);
    } catch {
      setDetail(operatorRow);
    }
    setReadiness(await fetchReadiness(operatorRow.operatorId));
  };

  const openWizard = () => {
    setOperatorForm(EMPTY_OPERATOR_FORM);
    setAdminForm(EMPTY_ADMIN_FORM);
    setCreatedOperator(null);
    setInviteInfo(null);
    setWizardError("");
    setWizardStep(1);
    setWizardOpen(true);
  };

  const closeWizard = () => {
    setWizardOpen(false);
    if (createdOperator) load();
  };

  const setOperatorField = (fieldName) => (event) =>
    setOperatorForm((currentForm) => ({
      ...currentForm,
      [fieldName]: fieldName === "code" ? event.target.value.toUpperCase() : event.target.value,
    }));

  const setAdminField = (fieldName) => (event) =>
    setAdminForm((currentForm) => ({ ...currentForm, [fieldName]: event.target.value }));

  const submitOperatorStep = async () => {
    setWizardError("");
    if (!operatorForm.name.trim() || !operatorForm.code.trim() || !operatorForm.licenseNumber.trim()) {
      setWizardError("Company name, operator code and licence number are required.");
      return;
    }
    if (!/^[A-Z0-9]{2,10}$/.test(operatorForm.code.trim())) {
      setWizardError("Operator code must be 2-10 letters/digits with no spaces — it is the tracking-ID prefix and cannot be changed later.");
      return;
    }
    if (operatorForm.licenseStatus === "VALID" && !operatorForm.licenseExpiresAt) {
      setWizardError("A licence expiry date is required when the licence status is VALID.");
      return;
    }
    setWizardBusy(true);
    try {
      const data = await api.post("/operators", {
        code: operatorForm.code.trim(),
        name: operatorForm.name.trim(),
        tradingName: operatorForm.tradingName.trim() || undefined,
        licenseNumber: operatorForm.licenseNumber.trim(),
        licenseStatus: operatorForm.licenseStatus,
        licenseIssuedAt: operatorForm.licenseIssuedAt || undefined,
        licenseExpiresAt: operatorForm.licenseExpiresAt || undefined,
        contactEmail: operatorForm.contactEmail.trim() || undefined,
        contactPhone: operatorForm.contactPhone.trim() || undefined,
        district: operatorForm.district.trim() || undefined,
        address: operatorForm.address.trim() || undefined,
      });
      setCreatedOperator(data.operator);
      setAdminForm((currentForm) => ({
        ...currentForm,
        email: currentForm.email || operatorForm.contactEmail.trim(),
        phone: currentForm.phone || operatorForm.contactPhone.trim(),
      }));
      setWizardStep(2);
    } catch (err) {
      setWizardError(apiErrorMessage(err, "Failed to register the operator."));
    } finally {
      setWizardBusy(false);
    }
  };

  const submitAdminStep = async () => {
    setWizardError("");
    if (!adminForm.fullName.trim() || !adminForm.email.trim()) {
      setWizardError("The first operator admin's full name and email are required for the invite link.");
      return;
    }
    if (!createdOperator?._id) {
      setWizardError("Register the operator first (step 1).");
      return;
    }
    setWizardBusy(true);
    try {
      const data = await api.post("/users", {
        fullName: adminForm.fullName.trim(),
        email: adminForm.email.trim(),
        phone: adminForm.phone.trim() || undefined,
        role: "OPERATOR_ADMIN",
        operatorId: createdOperator._id,
      });
      setInviteInfo({ link: data.inviteLink, expiresAt: data.inviteExpiresAt, email: data.user.email, phone: data.user.phone || adminForm.phone });
      setWizardStep(3);
    } catch (err) {
      setWizardError(apiErrorMessage(err, "Failed to create the operator admin. The operator record was created — retry this step."));
    } finally {
      setWizardBusy(false);
    }
  };

  const triggerSync = async () => {
    setSyncing(true);
    setNotice("");
    setError("");
    try {
      const result = await api.post("/operators/license-sync", {});
      setNotice(
        `Licensing sync complete: ${result.total} operators checked, ${result.changed} status change(s) at ${new Date(result.syncedAt).toLocaleTimeString()}.`
      );
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Licensing sync failed."));
    } finally {
      setSyncing(false);
    }
  };

  const filtered = rows.filter((operatorRow) => {
    if (licenseFilter && operatorRow.licenseStatus !== licenseFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        operatorRow.code.toLowerCase().includes(q) ||
        operatorRow.name.toLowerCase().includes(q) ||
        operatorRow.licenseNumber.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <>
      <PageHeader
        title="Operators & Licences"
        subtitle="Tenant compliance register: licence status, volumes, SLA performance, revenue assurance and open regulatory items."
        actions={
          <>
            {hasRole("MACRA_ADMIN") ? (
              <button onClick={openWizard} className={btnPrimary}>
                <Plus size={16} /> Register operator
              </button>
            ) : null}
            {hasRole("MACRA_ADMIN", "MACRA_OFFICER") ? (
            <button onClick={triggerSync} disabled={syncing} className={btnGhost}>
              <RefreshCw size={16} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Syncing…" : "Sync licences (mock)"}
            </button>
            ) : null}
          </>
        }
      />

      <ErrorBanner message={error} onRetry={load} />
      {notice ? (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">
          <ShieldCheck size={16} /> {notice}
        </p>
      ) : null}

      <div className={cx(cardCls, "mb-4 flex flex-wrap items-end gap-3 p-4")}>
        <div className="min-w-48 flex-1">
          <Field label="Search code, name or licence no.">
            <input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. MPS or MACRA-POST-001" />
          </Field>
        </div>
        <div className="min-w-44">
          <Field label="Licence status">
            <select className={inputCls} value={licenseFilter} onChange={(e) => setLicenseFilter(e.target.value)}>
              <option value="">All statuses</option>
              <option>VALID</option>
              <option>EXPIRED</option>
              <option>SUSPENDED</option>
              <option>PENDING</option>
            </select>
          </Field>
        </div>
      </div>

      {loading ? (
        <Spinner label="Loading operator compliance…" />
      ) : (
        <div className={cx(cardCls, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                  <th className="px-4 py-3 font-semibold">Operator</th>
                  <th className="px-4 py-3 font-semibold">Licence</th>
                  <th className="px-4 py-3 font-semibold">Expires</th>
                  <th className="px-4 py-3 text-right font-semibold">Parcels</th>
                  <th className="px-4 py-3 text-right font-semibold">Delivered</th>
                  <th className="px-4 py-3 text-right font-semibold">SLA %</th>
                  <th className="px-4 py-3 text-right font-semibold">Gross (MWK)</th>
                  <th className="px-4 py-3 text-right font-semibold">Fees (MWK)</th>
                  <th className="px-4 py-3 text-right font-semibold">Open items</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((operatorRow) => (
                  <Fragment key={operatorRow.operatorId}>
                    <tr
                      className="cursor-pointer border-b border-gray-100 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-macra-redDark"
                      tabIndex={0}
                      role="button"
                      aria-expanded={expanded === operatorRow.operatorId}
                      aria-label={`Toggle details for operator ${operatorRow.code}`}
                      onClick={() => toggleDetail(operatorRow)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleDetail(operatorRow);
                        }
                      }}
                    >
                      <td className="px-4 py-3">
                        <span className="font-bold text-gray-900">{operatorRow.code}</span>
                        <span className="block text-xs text-gray-600">{operatorRow.name}</span>
                      </td>
                      <td className="px-4 py-3">
                        <LicenseBadge status={operatorRow.licenseStatus} />
                        <span className="block text-[11px] text-gray-400">{operatorRow.licenseNumber}</span>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{dateOnly(operatorRow.licenseExpiresAt)}</td>
                      <td className="px-4 py-3 text-right font-medium">{num(operatorRow.totalParcels)}</td>
                      <td className="px-4 py-3 text-right text-gray-700">{num(operatorRow.delivered)}</td>
                      <td className="px-4 py-3 text-right">
                        <span className={cx("font-semibold", operatorRow.slaComplianceRate != null && operatorRow.slaComplianceRate < 80 ? "text-macra-redDark" : "text-gray-800")}>
                          {pct(operatorRow.slaComplianceRate)}
                        </span>
                        <span className="block text-[11px] text-gray-400">
                          {operatorRow.onTime}✓ · {operatorRow.atRisk}! · {operatorRow.delayed}✕
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">{mwkCompact(operatorRow.tariffMwk)}</td>
                      <td className="px-4 py-3 text-right font-medium">{mwkCompact(operatorRow.regulatoryFeeMwk)}</td>
                      <td className="px-4 py-3 text-right text-xs text-gray-700">
                        {operatorRow.openComplaints} complaints
                        <span className="block">{operatorRow.openGuardrails} guardrails</span>
                      </td>
                    </tr>
                    {expanded === operatorRow.operatorId ? (
                      <tr key={`${operatorRow.operatorId}-detail`} className="border-b border-gray-100 bg-gray-50">
                        <td colSpan={9} className="px-4 py-4">
                          {detail ? (
                            <>
                            <div className="grid gap-3 text-sm sm:grid-cols-3">
                              <div>
                                <p className="text-xs font-semibold uppercase text-gray-400">Details</p>
                                <p className="mt-1 font-medium text-gray-900">{detail.name}</p>
                                <p className="text-xs text-gray-600">{detail.tradingName || "—"} · {detail.district || "—"}</p>
                                <p className="text-xs text-gray-600">{detail.address || "—"}</p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold uppercase text-gray-400">Contact</p>
                                <p className="mt-1 text-xs text-gray-700">{detail.contactEmail || "—"}</p>
                                <p className="text-xs text-gray-700">{detail.contactPhone || "—"}</p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold uppercase text-gray-400">Licence sync</p>
                                <p className="mt-1 text-xs text-gray-700">
                                  Issued {dateOnly(detail.licenseIssuedAt)} · Expires {dateOnly(detail.licenseExpiresAt)}
                                </p>
                                <p className="text-xs text-gray-700">
                                  Last sync {dateOnly(detail.lastLicenseSyncAt)} ({detail.lastLicenseSyncSource || "—"})
                                </p>
                                <p className="text-xs text-gray-700">Active account: {detail.isActive ? "Yes" : "No"}</p>
                              </div>
                            </div>
                            <div className="mt-4 rounded-lg border border-gray-200 bg-white px-3 py-2">
                              <p className="text-xs font-semibold uppercase text-gray-400">Go-live readiness</p>
                              {readiness ? (
                                <ul className="mt-1 space-y-1 text-xs text-gray-700">
                                  <li>
                                    {detail.licenseStatus === "VALID" && (!detail.licenseExpiresAt || new Date(detail.licenseExpiresAt) > new Date()) ? "✓" : "—"} Licence VALID and unexpired
                                  </li>
                                  <li>
                                    {readiness.admins.some((adminRow) => adminRow.status === "ACTIVE") ? "✓" : "—"} Operator admin activated
                                    {readiness.admins.length && !readiness.admins.some((adminRow) => adminRow.status === "ACTIVE") ? " (invite pending)" : ""}
                                  </li>
                                  <li>{readiness.tariffs > 0 ? "✓" : "—"} Tariffs published — own or national reference ({readiness.tariffs})</li>
                                  <li>{readiness.serviceStandards > 0 ? "✓" : "—"} Service standards published ({readiness.serviceStandards})</li>
                                  <li>{readiness.activeFieldAgents > 0 ? "✓" : "—"} Active field agents ({readiness.activeFieldAgents})</li>
                                </ul>
                              ) : (
                                <p className="mt-1 text-xs text-gray-400">Checking…</p>
                              )}
                            </div>
                            </>
                          ) : (
                            <span className="text-sm text-gray-600">Loading operator detail…</span>
                          )}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
                {!filtered.length && (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-gray-600">
                      No operators match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={wizardOpen}
        onClose={closeWizard}
        title={`Register operator — step ${wizardStep} of 3`}
        wide
        footer={
          wizardStep === 3 ? (
            <button onClick={closeWizard} className={btnPrimary}>Done</button>
          ) : (
            <>
              <button onClick={closeWizard} className={btnGhost}>Cancel</button>
              {wizardStep === 1 ? (
                <button onClick={submitOperatorStep} className={btnPrimary} disabled={wizardBusy}>
                  {wizardBusy ? "Registering…" : "Create operator"}
                </button>
              ) : (
                <button onClick={submitAdminStep} className={btnPrimary} disabled={wizardBusy}>
                  {wizardBusy ? "Creating…" : "Create admin & get invite link"}
                </button>
              )}
            </>
          )
        }
      >
        {wizardError ? (
          <p className="mb-4 rounded-lg border border-macra-red/30 bg-macra-red/10 px-3 py-2 text-sm text-macra-redDark">{wizardError}</p>
        ) : null}

        {wizardStep === 1 ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Register an already-licensed operator as a DPCRIS tenant. Step 1 of 3 — operator &amp; licence.
              The code becomes the tracking-ID prefix and cannot be changed afterwards.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Operator code *">
                <input className={inputCls} value={operatorForm.code} onChange={setOperatorField("code")} placeholder="e.g. MPS" maxLength={10} />
              </Field>
              <Field label="Legal name *">
                <input className={inputCls} value={operatorForm.name} onChange={setOperatorField("name")} placeholder="e.g. Malawi Posts Corporation" />
              </Field>
              <Field label="Trading name">
                <input className={inputCls} value={operatorForm.tradingName} onChange={setOperatorField("tradingName")} />
              </Field>
              <Field label="Licence number *">
                <input className={inputCls} value={operatorForm.licenseNumber} onChange={setOperatorField("licenseNumber")} placeholder="e.g. MACRA-POST-001" />
              </Field>
              <Field label="Licence status">
                <select className={inputCls} value={operatorForm.licenseStatus} onChange={setOperatorField("licenseStatus")}>
                  <option>PENDING</option>
                  <option>VALID</option>
                  <option>EXPIRED</option>
                  <option>SUSPENDED</option>
                </select>
              </Field>
              <Field label="District">
                <input className={inputCls} value={operatorForm.district} onChange={setOperatorField("district")} />
              </Field>
              <Field label="Licence issued">
                <input className={inputCls} type="date" value={operatorForm.licenseIssuedAt} onChange={setOperatorField("licenseIssuedAt")} />
              </Field>
              <Field label="Licence expires">
                <input className={inputCls} type="date" value={operatorForm.licenseExpiresAt} onChange={setOperatorField("licenseExpiresAt")} />
              </Field>
              <Field label="Contact email">
                <input className={inputCls} type="email" value={operatorForm.contactEmail} onChange={setOperatorField("contactEmail")} />
              </Field>
              <Field label="Contact phone">
                <input className={inputCls} value={operatorForm.contactPhone} onChange={setOperatorField("contactPhone")} placeholder="+265 …" />
              </Field>
            </div>
            <Field label="Address">
              <input className={inputCls} value={operatorForm.address} onChange={setOperatorField("address")} />
            </Field>
          </div>
        ) : null}

        {wizardStep === 2 ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Operator <strong>{createdOperator?.code}</strong> created. Step 2 of 3 — invite its first administrator.
              They will set their own password from the link; the account stays pending until they do.
            </p>
            <Field label="Admin full name *">
              <input className={inputCls} value={adminForm.fullName} onChange={setAdminField("fullName")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Admin email *">
                <input className={inputCls} type="email" value={adminForm.email} onChange={setAdminField("email")} />
              </Field>
              <Field label="Admin phone">
                <input className={inputCls} value={adminForm.phone} onChange={setAdminField("phone")} placeholder="+265 …" />
              </Field>
            </div>
          </div>
        ) : null}

        {wizardStep === 3 && inviteInfo ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-700">
              Step 3 of 3 — share the invite link with the new operator admin for <strong>{createdOperator?.code}</strong>.
              They can then invite field agents from <strong>My Team</strong> in the Command Centre.
            </p>
            <ShareLinkPanel link={inviteInfo.link} kindLabel="Invite" email={inviteInfo.email} phone={inviteInfo.phone} expiresAt={inviteInfo.expiresAt} />
          </div>
        ) : null}
      </Modal>
    </>
  );
}


