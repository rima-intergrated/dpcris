import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateTime, num, prettyEnum } from "../utils/format";
import {
  Badge,
  btnGhost,
  cardCls,
  ErrorBanner,
  Field,
  inputCls,
  JsonView,
  PageHeader,
  Spinner,
  Select,
} from "../components/ui";

const ACTIONS = [
  "LOGIN", "LOGOUT", "LOGIN_FAILED", "MFA_CHALLENGE", "MFA_VERIFIED",
  "USER_CREATED", "USER_UPDATED", "USER_SUSPENDED",
  "OPERATOR_CREATED", "OPERATOR_UPDATED", "LICENSE_SYNCED",
  "PARCEL_CREATED", "PARCEL_STATUS_UPDATED", "PARCEL_IMPORTED",
  "TARIFF_CREATED", "TARIFF_UPDATED", "SLA_RULE_CREATED", "SLA_RULE_UPDATED",
  "COMPLAINT_CREATED", "COMPLAINT_UPDATED", "COMPLAINT_EVIDENCE_EXPORTED",
  "AI_GUARDRAIL_TRIGGERED", "AI_GUARDRAIL_OVERRIDDEN",
  "DATA_EXPORTED", "PII_ANONYMIZED", "CONSENT_UPDATED",
  "API_KEY_CREATED", "API_KEY_REVOKED", "SYSTEM",
];

const SEVERITY_TONES = { INFO: "info", WARN: "warning", CRITICAL: "danger" };

export default function AuditLogs() {
  const { hasRole } = useAuth();
  const isMacra = hasRole("MACRA_ADMIN", "MACRA_OFFICER");
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ action: "", operatorId: "", entityType: "" });
  const [operators, setOperators] = useState([]);
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    if (!isMacra) return;
    api.get("/operators", { limit: 100 }).then((d) => setOperators(d.data || [])).catch(() => {});
  }, [isMacra]);

  const load = useCallback(
    async (page = pagination.page) => {
      setLoading(true);
      setError("");
      try {
        const params = { page, limit: 25 };
        if (filters.action) params.action = filters.action;
        if (filters.operatorId) params.operatorId = filters.operatorId;
        if (filters.entityType.trim()) params.entityType = filters.entityType.trim();
        const data = await api.get("/audit-logs", params);
        setItems(data.data || []);
        setPagination(data.pagination);
      } catch (err) {
        setError(apiErrorMessage(err, "Failed to load audit logs."));
      } finally {
        setLoading(false);
      }
    },
    [filters, pagination.page]
  );

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.action, filters.operatorId]);

  return (
    <>
      <PageHeader
        title="Immutable Audit Log"
        subtitle="Write-only record of logins, licence syncs, parcel/tariff changes, AI guardrail actions and evidence exports. Entries cannot be edited or deleted."
        actions={
          <button onClick={() => load(pagination.page)} className={btnGhost} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />
      <ErrorBanner message={error} onRetry={() => load(pagination.page)} />

      <div className={cx(cardCls, "mb-4 flex flex-wrap items-end gap-3 p-4")}>
        <div className="w-full sm:w-56">
          <Field label="Action">
            <Select value={filters.action} onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, action: e.target.value }))}>
              <option value="">All actions</option>
              {ACTIONS.map((actionName) => (
                <option key={actionName} value={actionName}>{prettyEnum(actionName)}</option>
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
        <div className="w-full min-w-44 flex-1">
          <Field label="Entity type">
            <input
              className={inputCls}
              value={filters.entityType}
              onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, entityType: e.target.value }))}
              placeholder="Parcel, Complaint, Tariff…"
              onKeyDown={(e) => e.key === "Enter" && load(1)}
            />
          </Field>
        </div>
        <button onClick={() => load(1)} className={cx(btnGhost, "w-full shrink-0 justify-center sm:w-auto")}>
          Apply
        </button>
      </div>

      {loading ? (
        <Spinner label="Loading audit trail…" />
      ) : (
        <div className={cx(cardCls, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                  <th className="px-4 py-3 font-semibold">When</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                  <th className="px-4 py-3 font-semibold">Actor</th>
                  <th className="px-4 py-3 font-semibold">Entity</th>
                  <th className="px-4 py-3 font-semibold">Summary</th>
                </tr>
              </thead>
              <tbody>
                {items.map((log) => (
                  <Fragment key={log._id}>
                    <tr
                      className="cursor-pointer border-b border-gray-100 hover:bg-gray-50"
                      onClick={() => setExpanded(expanded === log._id ? null : log._id)}
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-gray-600">{dateTime(log.occurredAt || log.createdAt)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={SEVERITY_TONES[log.severity] || "outline"}>{prettyEnum(log.action)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {prettyEnum(log.actorType)}
                        {log.actorLabel ? <span className="block text-[11px] text-gray-400">{log.actorLabel}</span> : null}
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {log.entityType || "—"}
                        {log.entityId ? <span className="block max-w-44 truncate text-[11px] text-gray-400">{log.entityId}</span> : null}
                      </td>
                      <td className="max-w-md px-4 py-3 text-gray-800">{log.summary}</td>
                    </tr>
                    {expanded === log._id ? (
                      <tr key={`${log._id}-x`} className="border-b border-gray-100 bg-gray-50">
                        <td colSpan={5} className="px-4 py-4">
                          <div className="grid gap-3 lg:grid-cols-3">
                            <div>
                              <p className="mb-1 text-xs font-semibold uppercase text-gray-400">Before</p>
                              <JsonView data={log.snapshotBefore ?? null} />
                            </div>
                            <div>
                              <p className="mb-1 text-xs font-semibold uppercase text-gray-400">After</p>
                              <JsonView data={log.snapshotAfter ?? null} />
                            </div>
                            <div>
                              <p className="mb-1 text-xs font-semibold uppercase text-gray-400">Metadata</p>
                              <JsonView data={log.auditMetadata ?? null} />
                            </div>
                          </div>
                          <p className="mt-2 text-[11px] text-gray-400">
                            IP {log.ipAddress || "—"} · Request {log.requestId || "—"} · Operator {log.operatorId ? String(log.operatorId).slice(-6) : "— (MACRA/system)"}
                          </p>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
                {!items.length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-gray-600">
                      No audit entries match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3 text-sm text-gray-700">
            <span>Page {pagination.page} of {pagination.totalPages} · {num(pagination.total)} entries</span>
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


