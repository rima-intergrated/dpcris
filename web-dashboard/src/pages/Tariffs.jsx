import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateOnly, mwk, prettyEnum } from "../utils/format";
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

export default function Tariffs() {
  const { hasRole } = useAuth();
  const isMacra = hasRole("MACRA_ADMIN", "MACRA_OFFICER");
  const [items, setItems] = useState([]);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: "", serviceType: "STANDARD", originZone: "*", destinationZone: "*",
    weightBand: "0-1kg", basePriceMwk: "", regulatoryFeePct: "5",
    effectiveFrom: new Date().toISOString().slice(0, 10), operatorId: "",
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [tariffs, ops] = await Promise.all([
        api.get("/tariffs", { limit: 100 }),
        isMacra ? api.get("/operators", { limit: 100 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);
      setItems(tariffs.data || []);
      setOperators(ops.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load tariffs."));
    } finally {
      setLoading(false);
    }
  }, [isMacra]);

  useEffect(() => {
    load();
  }, [load]);

  const operatorCodeFor = (id) => (id ? operators.find((operatorOption) => String(operatorOption._id) === String(id))?.code || "Operator" : "National (MACRA)");

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post("/tariffs", {
        name: form.name,
        serviceType: form.serviceType,
        originZone: form.originZone || "*",
        destinationZone: form.destinationZone || "*",
        weightBand: form.weightBand,
        basePriceMwk: Number(form.basePriceMwk),
        regulatoryFeePct: form.regulatoryFeePct === "" ? undefined : Number(form.regulatoryFeePct),
        regulatoryFeeMwk: 0,
        effectiveFrom: new Date(form.effectiveFrom).toISOString(),
        operatorId: form.operatorId || null,
      });
      setNotice(`Tariff “${form.name}” created.`);
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to create tariff."));
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (tariff) => {
    setError("");
    try {
      await api.delete(`/tariffs/${tariff._id}`);
      setNotice(`Tariff “${tariff.name}” deactivated.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to deactivate tariff."));
    }
  };

  return (
    <>
      <PageHeader
        title="Tariffs (MWK)"
        subtitle="Effective-dated regulated tariffs. The compliance engine resolves operator-specific rows first, then MACRA national reference rows."
        actions={
          <>
            <button onClick={load} className={btnGhost} disabled={loading}>
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button onClick={() => setShowCreate(true)} className={btnBlack}>
              <Plus size={16} /> New tariff
            </button>
          </>
        }
      />
      <ErrorBanner message={error} onRetry={load} />
      {notice ? <p className="mb-4 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">{notice}</p> : null}

      {loading ? (
        <Spinner label="Loading tariffs…" />
      ) : (
        <div className={cx(cardCls, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Scope</th>
                  <th className="px-4 py-3 font-semibold">Service / Zone / Band</th>
                  <th className="px-4 py-3 text-right font-semibold">Base (MWK)</th>
                  <th className="px-4 py-3 text-right font-semibold">Fee</th>
                  <th className="px-4 py-3 font-semibold">Effective</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {items.map((tariff) => (
                  <tr key={tariff._id} className="border-b border-gray-100 last:border-0">
                    <td className="px-4 py-3 font-medium text-gray-900">{tariff.name}</td>
                    <td className="px-4 py-3">
                      <Badge tone={tariff.operatorId ? "ink" : "muted"}>{operatorCodeFor(tariff.operatorId)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {prettyEnum(tariff.serviceType)} · {tariff.originZone} → {tariff.destinationZone} · {tariff.weightBand}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">{mwk(tariff.basePriceMwk)}</td>
                    <td className="px-4 py-3 text-right text-gray-700">
                      {tariff.regulatoryFeePct != null ? `${tariff.regulatoryFeePct}%` : mwk(tariff.regulatoryFeeMwk)}
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {dateOnly(tariff.effectiveFrom)}
                      {tariff.effectiveTo ? ` → ${dateOnly(tariff.effectiveTo)}` : " → open"}
                    </td>
                    <td className="px-4 py-3">
                      {tariff.isActive ? (
                        <Badge tone="success" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="muted" dot>
                          Inactive
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {tariff.isActive ? (
                        <button onClick={() => deactivate(tariff)} className="text-xs font-semibold text-macra-redDark hover:underline">
                          Deactivate
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {!items.length && (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-600">No tariffs in scope.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create tariff"
        footer={
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setShowCreate(false)}>Cancel</button>
            <button className={btnPrimary} disabled={busy || !form.name.trim() || !form.basePriceMwk} onClick={create}>
              {busy ? "Creating…" : "Create tariff"}
            </button>
          </div>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Name">
              <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="MPS Standard 0-1kg LLW-BT" />
            </Field>
          </div>
          <Field label="Service type">
            <select className={inputCls} value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })}>
              {SERVICES.map((serviceType) => (
                <option key={serviceType} value={serviceType}>{prettyEnum(serviceType)}</option>
              ))}
            </select>
          </Field>
          <Field label="Weight band">
            <input className={inputCls} value={form.weightBand} onChange={(e) => setForm({ ...form, weightBand: e.target.value })} placeholder="0-1kg" />
          </Field>
          <Field label="Origin zone">
            <input className={inputCls} value={form.originZone} onChange={(e) => setForm({ ...form, originZone: e.target.value })} placeholder="Lilongwe or *" />
          </Field>
          <Field label="Destination zone">
            <input className={inputCls} value={form.destinationZone} onChange={(e) => setForm({ ...form, destinationZone: e.target.value })} placeholder="Blantyre or *" />
          </Field>
          <Field label="Base price (MWK)">
            <input className={inputCls} type="number" min="0" value={form.basePriceMwk} onChange={(e) => setForm({ ...form, basePriceMwk: e.target.value })} />
          </Field>
          <Field label="Regulatory fee %">
            <input className={inputCls} type="number" min="0" max="100" value={form.regulatoryFeePct} onChange={(e) => setForm({ ...form, regulatoryFeePct: e.target.value })} />
          </Field>
          <Field label="Effective from">
            <input className={inputCls} type="date" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
          </Field>
          {isMacra ? (
            <Field label="Scope">
              <select className={inputCls} value={form.operatorId} onChange={(e) => setForm({ ...form, operatorId: e.target.value })}>
                <option value="">National (MACRA reference)</option>
                {operators.map((operatorOption) => (
                  <option key={operatorOption._id} value={operatorOption._id}>{operatorOption.code} — {operatorOption.name}</option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>
        <p className="mt-3 text-xs text-gray-600">Operator admins create tariffs scoped to their own tenant automatically.</p>
      </Modal>
    </>
  );
}


