import { Fragment, useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateOnly, mwkCompact, num, pct } from "../utils/format";
import {
  btnGhost,
  cardCls,
  ErrorBanner,
  Field,
  inputCls,
  LicenseBadge,
  PageHeader,
  Spinner,
} from "../components/ui";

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
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const summary = await api.get("/dashboard/summary", { days: 30 });
      setRows(summary.operatorPerformance || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load operator compliance data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleDetail = async (operatorRow) => {
    if (expanded === operatorRow.operatorId) {
      setExpanded(null);
      setDetail(null);
      return;
    }
    setExpanded(operatorRow.operatorId);
    setDetail(null);
    try {
      const data = await api.get(`/operators/${operatorRow.operatorId}`);
      setDetail(data.operator);
    } catch {
      setDetail(operatorRow);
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
          hasRole("MACRA_ADMIN", "MACRA_OFFICER") ? (
            <button onClick={triggerSync} disabled={syncing} className={btnGhost}>
              <RefreshCw size={16} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Syncingâ€¦" : "Sync licences (mock)"}
            </button>
          ) : null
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
        <Spinner label="Loading operator complianceâ€¦" />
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
                      className="cursor-pointer border-b border-gray-100 hover:bg-gray-50"
                      onClick={() => toggleDetail(operatorRow)}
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
                          {operatorRow.onTime}âœ“ Â· {operatorRow.atRisk}! Â· {operatorRow.delayed}âœ•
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
                            <div className="grid gap-3 text-sm sm:grid-cols-3">
                              <div>
                                <p className="text-xs font-semibold uppercase text-gray-400">Details</p>
                                <p className="mt-1 font-medium text-gray-900">{detail.name}</p>
                                <p className="text-xs text-gray-600">{detail.tradingName || "â€”"} Â· {detail.district || "â€”"}</p>
                                <p className="text-xs text-gray-600">{detail.address || "â€”"}</p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold uppercase text-gray-400">Contact</p>
                                <p className="mt-1 text-xs text-gray-700">{detail.contactEmail || "â€”"}</p>
                                <p className="text-xs text-gray-700">{detail.contactPhone || "â€”"}</p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold uppercase text-gray-400">Licence sync</p>
                                <p className="mt-1 text-xs text-gray-700">
                                  Issued {dateOnly(detail.licenseIssuedAt)} Â· Expires {dateOnly(detail.licenseExpiresAt)}
                                </p>
                                <p className="text-xs text-gray-700">
                                  Last sync {dateOnly(detail.lastLicenseSyncAt)} ({detail.lastLicenseSyncSource || "â€”"})
                                </p>
                                <p className="text-xs text-gray-700">Active account: {detail.isActive ? "Yes" : "No"}</p>
                              </div>
                            </div>
                          ) : (
                            <span className="text-sm text-gray-600">Loading operator detailâ€¦</span>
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
    </>
  );
}


