import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, prettyEnum } from "../utils/format";
import {
  Badge,
  btnGhost,
  btnPrimary,
  btnBlack,
  cardCls,
  ErrorBanner,
  Field,
  inputCls,
  Modal,
  PageHeader,
  Spinner,
} from "../components/ui";

const SERVICES = ["STANDARD", "EXPRESS", "SAME_DAY", "OVERNIGHT", "ECONOMY"];

export default function ServiceStandards() {
  const { hasRole } = useAuth();
  const isMacra = hasRole("MACRA_ADMIN", "MACRA_OFFICER");
  const [items, setItems] = useState([]);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "", serviceType: "STANDARD", originZone: "*", destinationZone: "*",
    maxTransitHours: "72", atRiskThresholdPct: "80", escalateAfter: "24", operatorId: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [rules, ops] = await Promise.all([
        api.get("/service-standards", { limit: 100 }),
        isMacra ? api.get("/operators", { limit: 100 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);
      setItems(rules.data || []);
      setOperators(ops.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load service standards."));
    } finally {
      setLoading(false);
    }
  }, [isMacra]);

  useEffect(() => {
    load();
  }, [load]);

  const operatorCodeFor = (id) => (id ? operators.find((operatorOption) => String(operatorOption._id) === String(id))?.code || "Operator" : "National");

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post("/service-standards", {
        name: form.name,
        serviceType: form.serviceType,
        originZone: form.originZone || "*",
        destinationZone: form.destinationZone || "*",
        maxTransitHours: Number(form.maxTransitHours),
        atRiskThresholdPct: Number(form.atRiskThresholdPct),
        operatorId: form.operatorId || null,
        ruleConfig: { escalateAfterHoursOverdue: Number(form.escalateAfter || 24), autoTraceOnMinorDelay: true },
      });
      setNotice(`Service standard “${form.name}” created.`);
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to create service standard."));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (rule) => {
    setError("");
    try {
      await api.patch(`/service-standards/${rule._id}`, { isActive: !rule.isActive });
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to update rule."));
    }
  };

  return (
    <>
      <PageHeader
        title="Service Standards (SLA Rules)"
        subtitle="No-code transit budgets. Parcels are flagged ON_TIME / AT_RISK / DELAYED against the best-matching rule (operator-specific beats national, exact zone beats wildcard)."
        actions={
          <>
            <button onClick={load} className={btnGhost} disabled={loading}>
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button onClick={() => setShowCreate(true)} className={btnBlack}>
              <Plus size={16} /> New rule
            </button>
          </>
        }
      />
      <ErrorBanner message={error} onRetry={load} />
      {notice ? <p className="mb-4 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">{notice}</p> : null}

      {loading ? (
        <Spinner label="Loading service standards…" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((rule) => (
            <div key={rule._id} className={cx(cardCls, "p-4")}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-gray-900">{rule.name}</h3>
                {rule.isActive ? (
                        <Badge tone="success" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="muted" dot>
                          Inactive
                        </Badge>
                      )}
              </div>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-gray-600">Scope</dt><dd>{operatorCodeFor(rule.operatorId)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-600">Service</dt><dd>{prettyEnum(rule.serviceType)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-600">Route zone</dt><dd>{rule.originZone} → {rule.destinationZone}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-600">Max transit</dt><dd className="font-semibold">{rule.maxTransitHours}h</dd></div>
                <div className="flex justify-between"><dt className="text-gray-600">AT_RISK at</dt><dd>{rule.atRiskThresholdPct}% of budget</dd></div>
                <div className="flex justify-between"><dt className="text-gray-600">Escalate after</dt><dd>{rule.ruleConfig?.escalateAfterHoursOverdue ?? "—"}h overdue</dd></div>
              </dl>
              <button onClick={() => toggleActive(rule)} className="mt-3 text-xs font-semibold text-macra-redDark hover:underline">
                {rule.isActive ? "Deactivate rule" : "Reactivate rule"}
              </button>
            </div>
          ))}
          {!items.length && <p className="text-sm text-gray-600">No service standard rules in scope.</p>}
        </div>
      )}

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create service standard"
        footer={
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setShowCreate(false)}>Cancel</button>
            <button className={btnPrimary} disabled={busy || !form.name.trim() || !form.maxTransitHours} onClick={create}>
              {busy ? "Creating…" : "Create rule"}
            </button>
          </div>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Name">
              <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="National Express (default)" />
            </Field>
          </div>
          <Field label="Service type">
            <select className={inputCls} value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })}>
              {SERVICES.map((serviceType) => (
                <option key={serviceType} value={serviceType}>{prettyEnum(serviceType)}</option>
              ))}
            </select>
          </Field>
          <Field label="Origin zone">
            <input className={inputCls} value={form.originZone} onChange={(e) => setForm({ ...form, originZone: e.target.value })} placeholder="Lilongwe or *" />
          </Field>
          <Field label="Destination zone">
            <input className={inputCls} value={form.destinationZone} onChange={(e) => setForm({ ...form, destinationZone: e.target.value })} placeholder="Blantyre or *" />
          </Field>
          <Field label="Max transit hours">
            <input className={inputCls} type="number" min="1" value={form.maxTransitHours} onChange={(e) => setForm({ ...form, maxTransitHours: e.target.value })} />
          </Field>
          <Field label="AT_RISK threshold (%)">
            <input className={inputCls} type="number" min="1" max="100" value={form.atRiskThresholdPct} onChange={(e) => setForm({ ...form, atRiskThresholdPct: e.target.value })} />
          </Field>
          <Field label="Escalate after (hours overdue)">
            <input className={inputCls} type="number" min="0" value={form.escalateAfter} onChange={(e) => setForm({ ...form, escalateAfter: e.target.value })} />
          </Field>
          {isMacra ? (
            <Field label="Scope">
              <select className={inputCls} value={form.operatorId} onChange={(e) => setForm({ ...form, operatorId: e.target.value })}>
                <option value="">National (default)</option>
                {operators.map((operatorOption) => (
                  <option key={operatorOption._id} value={operatorOption._id}>{operatorOption.code} — {operatorOption.name}</option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>
      </Modal>
    </>
  );
}


