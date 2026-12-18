import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Printer, RefreshCw, Timer } from "lucide-react";

// Label rendering (QR/barcode encoders) loads only when a label is opened.
const ParcelLabel = lazy(() => import("../components/ParcelLabel"));
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateTime, mwk, num, prettyEnum } from "../utils/format";
import {
  btnGhost,
  cardCls,
  ConsentBadge,
  ErrorBanner,
  Field,
  inputCls,
  LicenseBadge,
  Modal,
  PageHeader,
  ParcelStatusBadge,
  SlaBadge,
  Spinner,
  Select,
} from "../components/ui";

const STATUSES = ["REGISTERED", "DISPATCHED", "IN_TRANSIT", "ARRIVED", "COLLECTED", "RETURNED", "CANCELLED"];
const SLA_STATUSES = ["ON_TIME", "AT_RISK", "DELAYED", "UNKNOWN"];

export default function Parcels() {
  const { hasRole } = useAuth();
  const isMacra = hasRole("MACRA_ADMIN", "MACRA_OFFICER");
  const [operators, setOperators] = useState([]);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ status: "", slaStatus: "", operatorId: "", search: "" });
  const [selected, setSelected] = useState(null);
  const [labelOpen, setLabelOpen] = useState(false);
  const [events, setEvents] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reevaluating, setReevaluating] = useState(false);

  useEffect(() => {
    if (!isMacra) return;
    api.get("/operators", { limit: 100 }).then((d) => setOperators(d.data || [])).catch(() => {});
  }, [isMacra]);

  const operatorNameById = useMemo(
    () => Object.fromEntries(operators.map((operatorOption) => [String(operatorOption._id), `${operatorOption.code}`])),
    [operators]
  );

  const load = useCallback(
    async (page = pagination.page) => {
      setLoading(true);
      setError("");
      try {
        const params = { page, limit: 20 };
        if (filters.status) params.status = filters.status;
        if (filters.slaStatus) params.slaStatus = filters.slaStatus;
        if (filters.operatorId) params.operatorId = filters.operatorId;
        if (filters.search.trim()) {
          // Accept typed IDs, pasted signed-QR payloads, tracking URLs and USB-scanner input.
          const extracted = filters.search.trim().toUpperCase().match(/MW-[A-Z0-9]+-\d{4}-\d+(?:-[0-9A-Z])?/);
          params.search = extracted ? extracted[0] : filters.search.trim();
        }
        const data = await api.get("/parcels", params);
        setItems(data.data || []);
        setPagination(data.pagination);
      } catch (err) {
        setError(apiErrorMessage(err, "Failed to load parcels."));
      } finally {
        setLoading(false);
      }
    },
    [filters, pagination.page]
  );

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.status, filters.slaStatus, filters.operatorId]);

  const openDetail = async (parcel) => {
    setSelected(parcel);
    setEvents([]);
    setDetailLoading(true);
    try {
      const [detail, ev] = await Promise.all([
        api.get(`/parcels/${parcel.trackingId}`),
        api.get(`/parcels/${parcel.trackingId}/events`),
      ]);
      setSelected(detail.parcel);
      setEvents(ev.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load parcel detail."));
    } finally {
      setDetailLoading(false);
    }
  };

  const reevaluate = async () => {
    if (!selected) return;
    setReevaluating(true);
    try {
      const data = await api.post(`/parcels/${selected.trackingId}/reevaluate-sla`, {});
      setSelected(data.parcel);
      await load(pagination.page);
    } catch (err) {
      setError(apiErrorMessage(err, "SLA re-evaluation failed."));
    } finally {
      setReevaluating(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Parcel Register"
        subtitle="Tenant-scoped parcel volumes with live SLA status. Select a parcel for its immutable lifecycle timeline."
        actions={
          <button onClick={() => load(pagination.page)} className={btnGhost} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => load(pagination.page)} />

      <div className={cx(cardCls, "mb-4 p-4")}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full min-w-44 flex-1">
            <Field label="Search tracking ID, scan QR, or phone">
              <input
                className={inputCls}
                type="search"
                enterKeyHint="search"
                value={filters.search}
                onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, search: e.target.value }))}
                placeholder="MW-MPS-2026-000001-X or scan..."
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
          <div className="w-full sm:w-40">
            <Field label="SLA">
              <Select value={filters.slaStatus} onChange={(e) => setFilters((currentFilters) => ({ ...currentFilters, slaStatus: e.target.value }))}>
                <option value="">All SLA</option>
                {SLA_STATUSES.map((optionValue) => (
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
        <p className="mt-3 text-xs leading-relaxed text-gray-600">
          Press Enter or Apply search to run this search. Status filters apply immediately.
        </p>
      </div>

      {loading ? (
        <Spinner label="Loading parcels…" />
      ) : (
        <div className={cx(cardCls, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                  <th className="px-4 py-3 font-semibold">Tracking ID</th>
                  <th className="px-4 py-3 font-semibold">Operator</th>
                  <th className="px-4 py-3 font-semibold">Route</th>
                  <th className="px-4 py-3 font-semibold">Service</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">SLA</th>
                  <th className="px-4 py-3 text-right font-semibold">Tariff (MWK)</th>
                  <th className="px-4 py-3 font-semibold">Registered</th>
                </tr>
              </thead>
              <tbody>
                {items.map((parcelRow) => (
                  <tr
                    key={parcelRow._id}
                    className="cursor-pointer border-b border-gray-100 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-macra-charcoal"
                    tabIndex={0}
                    role="button"
                    aria-label={`Open parcel ${parcelRow.trackingId}`}
                    onClick={() => openDetail(parcelRow)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openDetail(parcelRow);
                      }
                    }}
                  >
                    <td className="px-4 py-3 font-semibold text-gray-900">{parcelRow.trackingId}</td>
                    <td className="px-4 py-3 text-gray-700">{operatorNameById[String(parcelRow.operatorId)] || (isMacra ? "—" : "Mine")}</td>
                    <td className="px-4 py-3 text-gray-700">
                      {parcelRow.originDistrict} → {parcelRow.destinationDistrict}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{prettyEnum(parcelRow.serviceType)}</td>
                    <td className="px-4 py-3"><ParcelStatusBadge status={parcelRow.currentStatus} /></td>
                    <td className="px-4 py-3"><SlaBadge status={parcelRow.slaStatus} /></td>
                    <td className="px-4 py-3 text-right font-medium">{num(parcelRow.appliedTariffMwk)}</td>
                    <td className="px-4 py-3 text-gray-600">{dateTime(parcelRow.createdAt)}</td>
                  </tr>
                ))}
                {!items.length && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-gray-600">
                      No parcels match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3 text-sm text-gray-700">
            <span>
              Page {pagination.page} of {pagination.totalPages} · {num(pagination.total)} parcels
            </span>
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

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Parcel ${selected.trackingId}` : "Parcel detail"}
        wide
        footer={
          selected ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-gray-600">Expected delivery: {dateTime(selected.expectedDeliveryAt)}</span>
              <button onClick={() => setLabelOpen(true)} className={btnGhost}>
                <Printer size={16} /> Print label
              </button>
              <button onClick={reevaluate} disabled={reevaluating} className={btnGhost}>
                <Timer size={16} /> {reevaluating ? "Re-evaluating…" : "Re-evaluate SLA"}
              </button>
            </div>
          ) : null
        }
      >
        {selected ? (
          detailLoading ? (
            <Spinner label="Loading parcel timeline…" />
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-2">
                <ParcelStatusBadge status={selected.currentStatus} />
                <SlaBadge status={selected.slaStatus} />
                <ConsentBadge consent={selected.notificationConsent} />
                <LicenseBadge status={selected.operatorLicenseStatusSnapshot} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className={cx(cardCls, "p-4")}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600">Route &amp; service</h3>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div className="flex justify-between"><dt className="text-gray-600">From</dt><dd className="font-medium">{selected.origin} ({selected.originDistrict})</dd></div>
                    <div className="flex justify-between"><dt className="text-gray-600">To</dt><dd className="font-medium">{selected.destination} ({selected.destinationDistrict})</dd></div>
                    <div className="flex justify-between"><dt className="text-gray-600">Service</dt><dd>{prettyEnum(selected.serviceType)} · {selected.weightBand}</dd></div>
                    <div className="flex justify-between"><dt className="text-gray-600">Source</dt><dd>{prettyEnum(selected.source)}</dd></div>
                  </dl>
                </div>
                <div className={cx(cardCls, "p-4")}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600">Tariff &amp; revenue assurance</h3>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div className="flex justify-between"><dt className="text-gray-600">Applied tariff</dt><dd className="font-medium">{mwk(selected.appliedTariffMwk)}</dd></div>
                    <div className="flex justify-between"><dt className="text-gray-600">Regulatory fee</dt><dd>{mwk(selected.regulatoryFeeMwk)}</dd></div>
                    <div className="flex justify-between"><dt className="text-gray-600">Revenue balance</dt><dd>{mwk(selected.revenueBalanceMwk)}</dd></div>
                    <div className="flex justify-between"><dt className="text-gray-600">Declared value</dt><dd>{selected.declaredValueMwk != null ? mwk(selected.declaredValueMwk) : "—"}</dd></div>
                  </dl>
                </div>
                <div className={cx(cardCls, "p-4")}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600">Sender</h3>
                  <p className="mt-2 text-sm font-medium text-gray-900">{selected.senderName}</p>
                  <p className="text-sm text-gray-700">{selected.senderPhone}</p>
                  <p className="text-xs text-gray-600">{selected.senderAddress || "—"}</p>
                </div>
                <div className={cx(cardCls, "p-4")}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600">Receiver</h3>
                  <p className="mt-2 text-sm font-medium text-gray-900">{selected.receiverName}</p>
                  <p className="text-sm text-gray-700">{selected.receiverPhone}</p>
                  <p className="text-xs text-gray-600">{selected.receiverAddress || "—"}</p>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-gray-900">Immutable lifecycle timeline</h3>
                <ol className="mt-3 space-y-0">
                  {events.map((ev, idx) => (
                    <li key={ev._id} className="relative flex gap-3 pb-4 last:pb-0">
                      {idx < events.length - 1 ? <span className="absolute left-[7px] top-4 h-full w-px bg-gray-100" /> : null}
                      <span className="z-10 mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-macra-charcoal bg-white" />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <ParcelStatusBadge status={ev.eventType} />
                          <span className="text-xs text-gray-600">{dateTime(ev.eventTime)}</span>
                          {ev.location ? <span className="text-xs text-gray-400">@ {ev.location}</span> : null}
                        </div>
                        {ev.notes ? <p className="mt-1 text-sm text-gray-700">{ev.notes}</p> : null}
                        <p className="mt-0.5 text-xs text-gray-600">via {prettyEnum(ev.source)} · recorded {dateTime(ev.recordedAt)}</p>
                      </div>
                    </li>
                  ))}
                  {!events.length && <p className="text-sm text-gray-600">No events recorded.</p>}
                </ol>
              </div>
            </div>
          )
        ) : null}
      </Modal>

      <Modal
        open={labelOpen && Boolean(selected)}
        onClose={() => setLabelOpen(false)}
        title="Parcel label"
        footer={
          <button onClick={() => window.print()} className={btnGhost}>
            <Printer size={16} /> Print label
          </button>
        }
      >
        {selected ? (
          <Suspense fallback={<Spinner label="Preparing label…" />}>
            <ParcelLabel parcel={selected} />
          </Suspense>
        ) : null}
      </Modal>
    </>
  );
}


