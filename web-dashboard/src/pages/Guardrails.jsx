import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateTime, prettyEnum } from "../utils/format";
import {
  btnDanger,
  btnGhost,
  btnPrimary,
  cardCls,
  ErrorBanner,
  Field,
  GuardrailStatusBadge,
  inputCls,
  JsonView,
  Modal,
  PageHeader,
  SeverityBadge,
  Spinner,
  Select,
} from "../components/ui";

export default function Guardrails() {
  const { hasRole, user } = useAuth();
  const isMacra = hasRole("MACRA_ADMIN", "MACRA_OFFICER");
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState({ status: "TRIGGERED", severity: "", operatorId: "" });
  const [operators, setOperators] = useState([]);
  const [actionFor, setActionFor] = useState(null); // { item, mode: 'override'|'resolve' }
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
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
        const params = { page, limit: 20 };
        if (filters.status) params.status = filters.status;
        if (filters.severity) params.severity = filters.severity;
        if (filters.operatorId) params.operatorId = filters.operatorId;
        const data = await api.get("/guardrails/actions", params);
        setItems(data.data || []);
        setPagination(data.pagination);
      } catch (err) {
        setError(apiErrorMessage(err, "Failed to load guardrail actions."));
      } finally {
        setLoading(false);
      }
    },
    [filters, pagination.page]
  );

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.status, filters.severity, filters.operatorId]);

  const submitAction = async () => {
    if (!actionFor) return;
    setSubmitting(true);
    setError("");
    try {
      if (actionFor.mode === "override") {
        const data = await api.post(`/guardrails/actions/${actionFor.item._id}/override`, { reason: reason.trim() });
        setNotice(`Override recorded for ${data.guardrailAction.ruleKey} — the original automated reasoning remains on record.`);
      } else {
        await api.post(`/guardrails/actions/${actionFor.item._id}/resolve`, { notes: reason.trim() || undefined });
        setNotice(`Guardrail ${actionFor.item.ruleKey} marked resolved.`);
      }
      setActionFor(null);
      setReason("");
      await load(pagination.page);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not complete the guardrail action."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Explainable AI Guardrails"
        subtitle="Every automated regulatory action is logged with human-readable reasoning. MACRA officers may override an action — the override itself is permanently audited."
        actions={
          <button onClick={() => load(pagination.page)} className={btnGhost} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => load(pagination.page)} />
      {notice ? (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">
          <CheckCircle2 size={16} /> {notice}
        </p>
      ) : null}

      <div className={cx(cardCls, "mb-4 p-4")}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-44">
            <Field label="Status">
              <Select value={filters.status} onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, status: e.target.value }))}>
                <option value="">All statuses</option>
                <option value="TRIGGERED">Triggered</option>
                <option value="OVERRIDDEN">Overridden</option>
                <option value="RESOLVED">Resolved</option>
              </Select>
            </Field>
          </div>
          <div className="w-full sm:w-44">
            <Field label="Severity">
              <Select value={filters.severity} onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, severity: e.target.value }))}>
                <option value="">All severities</option>
                <option>LOW</option>
                <option>MEDIUM</option>
                <option>HIGH</option>
                <option>CRITICAL</option>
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
        </div>
        <p className="mt-3 text-xs leading-relaxed text-gray-600">Operator admins see only their own tenant&apos;s guardrails.</p>
      </div>

      {loading ? (
        <Spinner label="Loading guardrail actions…" />
      ) : (
        <div className="space-y-3">
          {items.map((guardrailAction) => {
            const isExpanded = expanded === guardrailAction._id;
            return (
              <div key={guardrailAction._id} className={cx(cardCls, "p-4")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={guardrailAction.severity} />
                      <span className="font-bold text-gray-900">{guardrailAction.ruleKey}</span>
                      <GuardrailStatusBadge status={guardrailAction.status} />
                      <span className="text-xs text-gray-400">{prettyEnum(guardrailAction.aiMode)}</span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-gray-800">{guardrailAction.triggerReason}</p>
                    <p className="mt-1.5 text-xs text-gray-600">
                      Action taken: <strong className="text-gray-800">{prettyEnum(guardrailAction.actionTaken)}</strong> ·{" "}
                      {guardrailAction.parcelId?.trackingId ? (
                        <span className="font-medium text-macra-redDark">{guardrailAction.parcelId.trackingId}</span>
                      ) : (
                        "No parcel"
                      )}{" "}
                      · {guardrailAction.operatorId?.code || "—"} · {dateTime(guardrailAction.createdAt)}
                    </p>
                    {guardrailAction.humanOverride ? (
                      <div className="mt-2 rounded-lg border border-gray-300 bg-macra-red/10 px-3 py-2 text-xs text-gray-800">
                        <strong>Human override</strong> by {guardrailAction.overriddenById?.email || "MACRA officer"} on{" "}
                        {dateTime(guardrailAction.overriddenAt)}: “{guardrailAction.overrideReason}”
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    {isMacra && guardrailAction.status === "TRIGGERED" ? (
                      <>
                        <button
                          className={btnDanger}
                          onClick={() => {
                            setActionFor({ item: guardrailAction, mode: "override" });
                            setReason("");
                          }}
                        >
                          <ShieldAlert size={14} aria-hidden="true" /> Human Override
                        </button>
                        <button
                          className={btnGhost}
                          onClick={() => {
                            setActionFor({ item: guardrailAction, mode: "resolve" });
                            setReason("");
                          }}
                        >
                          <CheckCircle2 size={14} aria-hidden="true" /> Mark resolved
                        </button>
                      </>
                    ) : null}
                    <button
                      className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-semibold text-macra-redDark underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2"
                      aria-expanded={isExpanded}
                      aria-controls={`guardrail-${guardrailAction._id}-data`}
                      onClick={() => setExpanded(isExpanded ? null : guardrailAction._id)}
                    >
                      {isExpanded ? "Hide trigger data" : "Show trigger data"}
                    </button>
                  </div>
                </div>
                {isExpanded ? (
                  <div id={`guardrail-${guardrailAction._id}-data`} className="mt-3">
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">Rule inputs (snapshot)</p>
                    <JsonView data={guardrailAction.triggerSnapshot ?? {}} />
                  </div>
                ) : null}
              </div>
            );
          })}
          {!items.length && (
            <div className={cx(cardCls, "px-6 py-10 text-center text-sm text-gray-600")}>
              No guardrail actions match the current filters.
            </div>
          )}

          <div className="flex items-center justify-between text-sm text-gray-700">
            <span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} actions</span>
            <div className="flex gap-2">
              <button className={btnGhost} disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>Prev</button>
              <button className={btnGhost} disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>Next</button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(actionFor)}
        onClose={() => setActionFor(null)}
        title={actionFor?.mode === "override" ? "Human Override — Guardrail Action" : "Resolve Guardrail Action"}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <button className={btnGhost} onClick={() => setActionFor(null)}>Cancel</button>
            <button
              className={actionFor?.mode === "override" ? btnDanger : btnPrimary}
              disabled={submitting || (actionFor?.mode === "override" && reason.trim().length < 5)}
              onClick={submitAction}
            >
              {submitting ? "Recording…" : actionFor?.mode === "override" ? "Record override" : "Mark resolved"}
            </button>
          </div>
        }
      >
        {actionFor ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-gray-50 px-3 py-2.5 text-sm">
              <span className="font-bold text-gray-900">{actionFor.item.ruleKey}</span>{" "}
              <SeverityBadge severity={actionFor.item.severity} />{" "}
              <span className="text-gray-700">for {actionFor.item.parcelId?.trackingId || "—"}</span>
              <p className="mt-1 text-xs text-gray-700">{actionFor.item.triggerReason}</p>
            </div>
            {actionFor.mode === "override" ? (
              <>
                <p className="text-sm text-gray-700">
                  You are about to stand down this automated action as <strong>{user?.email}</strong>. The original
                  automated reasoning stays on record; your override and reason are written to the immutable audit log.
                </p>
                <Field
                  label="Override reason (required)"
                  id="guardrail-override-reason"
                  required
                  hint={`Minimum 5 characters — be specific (e.g. evidence reviewed, carrier explanation). Currently ${reason.trim().length} character${reason.trim().length === 1 ? "" : "s"}.`}
                >
                  <textarea
                    className={inputCls}
                    rows={4}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Reviewed depot CCTV and carrier trace; delay was caused by flooding on the M1, parcel delivered same day."
                  />
                </Field>
              </>
            ) : (
              <Field label="Resolution notes (optional)">
                <textarea
                  className={inputCls}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Operator provided proof of delivery; trace closed."
                />
              </Field>
            )}
          </div>
        ) : null}
      </Modal>
    </>
  );
}


