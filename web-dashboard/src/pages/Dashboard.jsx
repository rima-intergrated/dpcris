import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  FileWarning,
  Package,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Tags,
  Timer,
} from "lucide-react";
import { api, apiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { cx, dateTime, mwkCompact, num, pct, prettyEnum, timeAgo } from "../utils/format";
import {
  btnGhost,
  cardCls,
  inputCls,
  ComplaintStatusBadge,
  ErrorBanner,
  LicenseBadge,
  PageHeader,
  ParcelStatusBadge,
  SeverityBadge,
  SlaBadge,
  Spinner,
  StatCard,
} from "../components/ui";

const SLA_COLORS = { ON_TIME: "#424242", AT_RISK: "rgba(254,0,2,0.45)", DELAYED: "#FE0002", UNKNOWN: "#FFFFFF" };
const CHART_RED = "#FE0002";
const CHART_GRAY = "#424242";
const CHART_GRAY_SOFT = "#9E9E9E";

export default function Dashboard() {
  const { hasRole } = useAuth();
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [live, setLive] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await api.get("/dashboard/summary", { days });
      setSummary(data);
      setLastUpdated(new Date());
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load the regulatory summary."));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [live, load]);

  const runSlaEvaluation = async () => {
    setEvaluating(true);
    setError("");
    try {
      await api.post("/service-standards/evaluate-overdue", {});
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "SLA evaluation failed."));
    } finally {
      setEvaluating(false);
    }
  };

  const kpis = summary?.kpis;
  const slaPieData = useMemo(
    () =>
      (summary?.charts?.parcelsBySlaStatus || [])
        .filter((s) => s.count > 0)
        .map((statusSlice) => ({ name: prettyEnum(statusSlice.status), value: statusSlice.count, key: statusSlice.status })),
    [summary]
  );

  if (loading && !summary) {
    return (
      <>
        <PageHeader title="Command Overview" subtitle="National postal & courier regulatory picture" />
        <Spinner label="Loading regulatory summary…" />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Command Overview"
        subtitle={
          summary
            ? `${summary.scope.isGlobal ? "National view (all operators)" : "Operator-scoped view"} · Updated ${lastUpdated ? timeAgo(lastUpdated) : "—"}`
            : "National postal & courier regulatory picture"
        }
        actions={
          <>
            <select
              className={cx(inputCls, "w-auto font-medium")}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              aria-label="Period"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <button
              onClick={() => setLive((v) => !v)}
              aria-pressed={live}
              className={cx(btnGhost, live && "border-macra-charcoal bg-macra-red/10 text-macra-redDark")}
              title={live ? "Pause live polling" : "Resume live polling (every 15s)"}
            >
              {live ? <Pause size={16} /> : <Play size={16} />}
              {live ? "Live · 15s" : "Paused"}
            </button>
            <button onClick={load} className={btnGhost} disabled={loading}>
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            {hasRole("MACRA_ADMIN", "MACRA_OFFICER", "OPERATOR_ADMIN") ? (
              <button onClick={runSlaEvaluation} disabled={evaluating} className={btnGhost}>
                <Timer size={16} /> {evaluating ? "Evaluating…" : "Re-run SLA evaluation"}
              </button>
            ) : null}
          </>
        }
      />

      <ErrorBanner message={error} onRetry={load} />

      {summary && kpis ? (
        <div className="space-y-5">
          {/* KPI row */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Package}
              label="Total parcels"
              value={num(kpis.totalParcels)}
              sub={`${num(kpis.parcelsInPeriod)} in last ${summary.periodDays} days`}
            />
            <StatCard
              icon={Timer}
              label="SLA compliance"
              value={pct(kpis.slaComplianceRate)}
              sub={`${num(kpis.slaCounts.onTime)} on time · ${num(kpis.slaCounts.delayed)} delayed`}
              tone={kpis.slaComplianceRate != null && kpis.slaComplianceRate < 80 ? "text-macra-redDark" : "text-gray-800"}
            />
            <StatCard
              icon={Banknote}
              label="Regulatory fees (period)"
              value={mwkCompact(kpis.revenuePeriodMwk.regulatoryFeeMwk)}
              sub={`All-time ${mwkCompact(kpis.revenueAllTimeMwk.regulatoryFeeMwk)} · period revenue ${mwkCompact(kpis.revenuePeriodMwk.tariffMwk)}`}
              tone="text-macra-redDark"
            />
            <StatCard
              icon={Building2}
              label="Active operators"
              value={`${kpis.activeOperators} / ${kpis.operatorsInScope}`}
              sub={Object.entries(kpis.operatorsByLicenseStatus || {})
                .map(([s, c]) => `${prettyEnum(s)}: ${c}`)
                .join(" · ") || "No operators in scope"}
            />
            <StatCard
              icon={AlertTriangle}
              label="Delayed parcels"
              value={num(kpis.slaCounts.delayed)}
              sub={`${num(kpis.slaCounts.atRisk)} at risk right now`}
              tone="text-macra-redDark"
            />
            <StatCard
              icon={ShieldAlert}
              label="Triggered guardrails"
              value={num(kpis.openGuardrails)}
              sub="Automated actions awaiting officer review"
              tone="text-macra-redDark"
            />
            <StatCard
              icon={FileWarning}
              label="Open complaints"
              value={num(kpis.openComplaints)}
              sub={Object.entries(kpis.complaintsByStatus || {})
                .map(([s, c]) => `${prettyEnum(s)}: ${c}`)
                .join(" · ") || "None"}
              tone="text-macra-redDark"
            />
            <StatCard
              icon={Banknote}
              label="Gross tariff volume (all-time)"
              value={mwkCompact(kpis.revenueAllTimeMwk.tariffMwk)}
              sub={`Operator revenue balance ${mwkCompact(kpis.revenueAllTimeMwk.revenueBalanceMwk)}`}
            />
          </div>

          {/* Quick tools (Magnific-style home grid) */}
          <section aria-label="Quick tools">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="text-base font-bold tracking-tight text-gray-900">Quick tools</h2>
              <p className="hidden text-xs text-gray-600 sm:block">Jump straight into a register — or press ⌘K anywhere</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[
                { to: "/parcels", icon: Package, title: "Parcel register", desc: "Volumes, routes and lifecycle timelines", meta: `${num(kpis.totalParcels)} total` },
                { to: "/guardrails", icon: ShieldAlert, title: "AI guardrails", desc: "Review automated regulatory actions", meta: `${num(kpis.openGuardrails)} open` },
                { to: "/complaints", icon: FileWarning, title: "Complaints & evidence", desc: "Cases, evidence packs and resolution", meta: `${num(kpis.openComplaints)} open` },
                { to: "/operators", icon: Building2, title: "Operators & licences", desc: "Compliance register and licence sync", meta: `${kpis.activeOperators} active` },
                { to: "/tariffs", icon: Tags, title: "Tariffs", desc: "Effective-dated MWK schedules and levies", meta: "Revenue assurance" },
                { to: "/service-standards", icon: Timer, title: "Service standards", desc: "No-code SLA rules by route", meta: `${num(kpis.slaCounts.delayed)} delayed` },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.to}
                    to={tool.to}
                    className={cx(
                      cardCls,
                      "group flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2"
                    )}
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-macra-charcoal text-white transition group-hover:bg-macra-redDark" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-gray-900">{tool.title}</span>
                      <span className="mt-0.5 block text-sm leading-snug text-gray-600">{tool.desc}</span>
                      <span className="mt-1.5 block text-xs font-semibold text-macra-redDark">{tool.meta}</span>
                    </span>
                    <ArrowRight size={16} className="mt-1 shrink-0 text-gray-400 transition group-hover:text-gray-800" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Charts row 1 */}
          <div className="grid gap-4 xl:grid-cols-3">
            <div className={cx(cardCls, "p-4 xl:col-span-2")}>
              <h3 className="text-sm font-bold text-gray-900">Parcel volume — last {summary.periodDays} days</h3>
              <div className="mt-3 h-64" role="img" aria-label={`Area chart of parcels registered per day over the last ${summary.periodDays} days. Use the parcel and operator tables below for exact values.`}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary.charts.volumeByDay} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E3E3E3" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => String(d).slice(5)} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={36} />
                    <Tooltip
                      formatter={(value, name) => [name === "count" ? num(value) : mwkCompact(value), name === "count" ? "Parcels" : name]}
                      labelFormatter={(d) => `Date: ${d}`}
                    />
                    <Legend />
                    <Area type="monotone" dataKey="count" name="Parcels" stroke={CHART_RED} fill={CHART_RED} fillOpacity={0.25} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className={cx(cardCls, "p-4")}>
              <h3 className="text-sm font-bold text-gray-900">SLA outcomes</h3>
              {slaPieData.length ? (
                <div
                  className="mt-3 h-64"
                  role="img"
                  aria-label={`SLA outcomes chart: ${slaPieData.map((entry) => `${prettyEnum(entry.key)} ${num(entry.value)}`).join(", ")}.`}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={slaPieData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                        {slaPieData.map((entry) => (
                          <Cell key={entry.key} fill={SLA_COLORS[entry.key] || "#FFFFFF"} stroke="#424242" strokeWidth={entry.key === "UNKNOWN" ? 1 : 0} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value, name) => [num(value), name]} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-16 text-center text-sm text-gray-600">No SLA-evaluated parcels yet.</p>
              )}
            </div>
          </div>

          {/* Charts row 2 */}
          <div className="grid gap-4 xl:grid-cols-3">
            <div className={cx(cardCls, "p-4")}>
              <h3 className="text-sm font-bold text-gray-900">Volume by destination district</h3>
              <div className="mt-3 h-60" role="img" aria-label="Bar chart of parcel volume by destination district. Exact district values are in the operator performance table below.">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.charts.parcelsByDestinationDistrict} layout="vertical" margin={{ left: 8, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E3E3E3" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="district" tick={{ fontSize: 11 }} width={84} />
                    <Tooltip formatter={(v) => [num(v), "Parcels"]} />
                    <Bar dataKey="count" name="Parcels" fill={CHART_GRAY} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className={cx(cardCls, "p-4")}>
              <h3 className="text-sm font-bold text-gray-900">Revenue by operator (MWK)</h3>
              <div className="mt-3 h-60" role="img" aria-label="Bar chart of gross tariffs and regulatory fees by operator in MWK. Exact values are in the operator performance table below.">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.operatorPerformance} margin={{ bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E3E3E3" />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} angle={-18} textAnchor="end" interval={0} />
                    <YAxis tickFormatter={(v) => mwkCompact(v)} tick={{ fontSize: 11 }} width={64} />
                    <Tooltip formatter={(v, name) => [mwkCompact(v), name]} />
                    <Legend />
                    <Bar dataKey="tariffMwk" name="Gross tariffs" fill={CHART_RED} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="regulatoryFeeMwk" name="Regulatory fees" fill={CHART_GRAY_SOFT} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className={cx(cardCls, "p-4")}>
              <h3 className="text-sm font-bold text-gray-900">Parcels by status & service</h3>
              <div className="mt-3 space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Lifecycle status</p>
                  <div className="flex flex-wrap gap-1.5">
                    {summary.charts.parcelsByStatus.map((statusSlice) => (
                      <span key={statusSlice.status} className="inline-flex items-center gap-1.5">
                        <ParcelStatusBadge status={statusSlice.status} />
                        <span className="text-xs font-semibold text-gray-700">{num(statusSlice.count)}</span>
                      </span>
                    ))}
                    {!summary.charts.parcelsByStatus.length && <span className="text-sm text-gray-400">No parcels</span>}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Service type</p>
                  <div className="space-y-1.5">
                    {summary.charts.parcelsByServiceType.map((serviceSlice) => {
                      const maxCount = Math.max(1, ...summary.charts.parcelsByServiceType.map((slice) => slice.count));
                      return (
                        <div key={serviceSlice.serviceType} className="flex items-center gap-2 text-xs">
                          <span className="w-24 shrink-0 font-medium text-gray-700">{prettyEnum(serviceSlice.serviceType)}</span>
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                            <span className="block h-full rounded-full bg-macra-red" style={{ width: `${(serviceSlice.count / maxCount) * 100}%` }} />
                          </span>
                          <span className="w-10 text-right font-semibold text-gray-800">{num(serviceSlice.count)}</span>
                        </div>
                      );
                    })}
                    {!summary.charts.parcelsByServiceType.length && <span className="text-sm text-gray-400">No parcels</span>}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Operator performance + alerts */}
          <div className="grid gap-4 xl:grid-cols-3">
            <div className={cx(cardCls, "overflow-hidden xl:col-span-2")}>
              <div className="flex items-center justify-between px-4 py-3">
                <h3 className="text-sm font-bold text-gray-900">Operator compliance</h3>
                <Link to="/operators" className="text-sm font-semibold text-macra-redDark hover:underline">
                  View all operators →
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-y border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                      <th className="px-4 py-2.5 font-semibold">Operator</th>
                      <th className="px-4 py-2.5 font-semibold">Licence</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Parcels</th>
                      <th className="px-4 py-2.5 text-right font-semibold">SLA %</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Fees (MWK)</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Open items</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.operatorPerformance.map((operatorRow) => (
                      <tr key={operatorRow.operatorId} className="border-b border-gray-100 last:border-0">
                        <td className="px-4 py-3">
                          <span className="font-semibold text-gray-900">{operatorRow.code}</span>{" "}
                          <span className="text-gray-600">{operatorRow.name}</span>
                        </td>
                        <td className="px-4 py-3">
                          <LicenseBadge status={operatorRow.licenseStatus} />
                        </td>
                        <td className="px-4 py-3 text-right font-medium">{num(operatorRow.totalParcels)}</td>
                        <td className="px-4 py-3 text-right">
                          <span className={cx("font-semibold", operatorRow.slaComplianceRate != null && operatorRow.slaComplianceRate < 80 ? "text-macra-redDark" : "text-gray-800")}>
                            {pct(operatorRow.slaComplianceRate)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">{mwkCompact(operatorRow.regulatoryFeeMwk)}</td>
                        <td className="px-4 py-3 text-right text-xs text-gray-700">
                          {operatorRow.openComplaints} complaints · {operatorRow.openGuardrails} guardrails
                        </td>
                      </tr>
                    ))}
                    {!summary.operatorPerformance.length && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-gray-600">
                          No operators in scope.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4">
              <div className={cx(cardCls, "p-4")}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900">Triggered guardrails</h3>
                  <Link to="/guardrails" className="text-xs font-semibold text-macra-redDark hover:underline">
                    Review →
                  </Link>
                </div>
                <ul className="mt-3 space-y-3">
                  {summary.recent.guardrails.map((guardrailAction) => (
                    <li key={guardrailAction._id} className="text-sm">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SeverityBadge severity={guardrailAction.severity} />
                        <span className="font-semibold text-gray-900">{guardrailAction.ruleKey}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-gray-700">{guardrailAction.triggerReason}</p>
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        {guardrailAction.parcelId?.trackingId || "—"} · {timeAgo(guardrailAction.createdAt)}
                      </p>
                    </li>
                  ))}
                  {!summary.recent.guardrails.length && <li className="text-sm text-gray-600">No triggered guardrails right now.</li>}
                </ul>
              </div>

              <div className={cx(cardCls, "p-4")}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900">Latest complaints</h3>
                  <Link to="/complaints" className="text-xs font-semibold text-macra-redDark hover:underline">
                    Open queue →
                  </Link>
                </div>
                <ul className="mt-3 space-y-3">
                  {summary.recent.complaints.map((complaintRow) => (
                    <li key={complaintRow._id} className="text-sm">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ComplaintStatusBadge status={complaintRow.status} />
                        <span className="font-semibold text-gray-900">{complaintRow.referenceNo}</span>
                        <span className="text-xs text-gray-600">{prettyEnum(complaintRow.category)}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-gray-700">{complaintRow.description}</p>
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        {complaintRow.operatorId?.code || "—"} · {timeAgo(complaintRow.createdAt)}
                      </p>
                    </li>
                  ))}
                  {!summary.recent.complaints.length && <li className="text-sm text-gray-600">No complaints in scope.</li>}
                </ul>
              </div>
            </div>
          </div>

          {/* Recent parcels */}
          <div className={cx(cardCls, "overflow-hidden")}>
            <div className="flex items-center justify-between px-4 py-3">
              <h3 className="text-sm font-bold text-gray-900">Latest parcels</h3>
              <Link to="/parcels" className="text-sm font-semibold text-macra-redDark hover:underline">
                Parcel register →
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-y border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                    <th className="px-4 py-2.5 font-semibold">Tracking ID</th>
                    <th className="px-4 py-2.5 font-semibold">Route</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">SLA</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Fee (MWK)</th>
                    <th className="px-4 py-2.5 font-semibold">Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recent.parcels.map((parcelRow) => (
                    <tr key={parcelRow._id} className="border-b border-gray-100 last:border-0">
                      <td className="px-4 py-3 font-semibold text-gray-900">{parcelRow.trackingId}</td>
                      <td className="px-4 py-3 text-gray-700">
                        {parcelRow.originDistrict} → {parcelRow.destinationDistrict}
                      </td>
                      <td className="px-4 py-3">
                        <ParcelStatusBadge status={parcelRow.currentStatus} />
                      </td>
                      <td className="px-4 py-3">
                        <SlaBadge status={parcelRow.slaStatus} />
                      </td>
                      <td className="px-4 py-3 text-right">{num(parcelRow.regulatoryFeeMwk)}</td>
                      <td className="px-4 py-3 text-gray-600">{dateTime(parcelRow.createdAt)}</td>
                    </tr>
                  ))}
                  {!summary.recent.parcels.length && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-gray-600">
                        No parcels registered yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
