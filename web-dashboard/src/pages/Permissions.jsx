import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, Loader2, Lock, RotateCcw, Search, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, apiErrorMessage } from "../services/api";
import { Badge, btnPrimary, cardCls, ErrorBanner, Field, inputCls, Notice, PageHeader, Spinner, StatCard } from "../components/ui";
import { cx, prettyEnum } from "../utils/format";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2";

const GROUP_LABELS = {
  dashboard: "Dashboard",
  users: "Users & access",
  operators: "Operators & licences",
  parcels: "Parcels",
  complaints: "Complaints",
  tariffs: "Tariffs",
  sla: "Service standards",
  guardrails: "AI guardrails",
  audit: "Audit trail",
  admin: "Administration",
  roles: "Roles & permissions",
};
const GROUP_ORDER = ["dashboard", "users", "operators", "parcels", "complaints", "tariffs", "sla", "guardrails", "audit", "admin", "roles"];

const ACTION_LABELS = {
  read: "Read", write: "Write", suspend: "Suspend", create: "Create", update: "Edit",
  licenseSync: "Licence sync", apiKeyManage: "API keys", applicationsRead: "Applications read",
  applicationsManage: "Applications manage", fieldConfig: "Field options", manage: "Manage", override: "Override",
  reserveIds: "Reserve tracking IDs", readOwn: "Read own", readMine: "Read mine", anonymize: "Anonymise expired PII",
};

const DESCRIPTIONS = {
  "dashboard:read": "View the Command Overview KPIs and charts",
  "users:read": "List and view user accounts",
  "users:write": "Create accounts and send invite / reset links",
  "users:suspend": "Suspend or reactivate accounts",
  "operators:read": "View the operator & licence register",
  "operators:create": "Register new operators",
  "operators:update": "Edit operator and licence details",
  "operators:licenseSync": "Run licence registry sync",
  "operators:apiKeyManage": "Manage operator ingest API keys",
  "operators:applicationsRead": "Review operator applications",
  "operators:applicationsManage": "Approve, reject or convert applications",
  "operators:fieldConfig": "Maintain capture options (branches, service types, weight bands) from the field app",
  "parcels:read": "View parcels, timelines and print labels",
  "parcels:write": "Create parcels, post events, import CSV",
  "parcels:reserveIds": "Reserve offline tracking-ID blocks",
  "tariffs:read": "View tariff schedules",
  "tariffs:manage": "Publish and edit tariffs",
  "sla:read": "View SLA service standards",
  "sla:manage": "Edit SLA rules and thresholds",
  "complaints:read": "View complaint queue and evidence",
  "complaints:create": "Lodge complaints (incl. consumer self-service)",
  "complaints:readOwn": "Read complaints within own operator tenant",
  "complaints:readMine": "Consumer: read own complaints only",
  "complaints:manage": "Resolve, escalate and reply to complaints",
  "guardrails:read": "View automated guardrail actions",
  "guardrails:override": "Override or resolve guardrail actions",
  "audit:read": "View the immutable audit trail",
  "admin:anonymize": "Run PII anonymisation retention job",
  "roles:read": "View this roles & permissions matrix",
  "roles:manage": "Change role permission bundles",
};

function setsEqual(a, b) {
  const sa = new Set(a || []);
  const sb = new Set(b || []);
  return sa.size === sb.size && [...sa].every((p) => sb.has(p));
}

/**
 * Roles & Permissions matrix (flexible permissions control).
 * Toggles are staged locally and applied with one Save (per changed role);
 * the server enforces the saved bundles immediately. MACRA_ADMIN is the
 * immutable super-admin — always all permissions, shown locked.
 */
export default function Permissions() {
  const { canPermission } = useAuth();
  const canManage = canPermission("roles:manage");

  const [roles, setRoles] = useState([]);
  const [allPermissions, setAllPermissions] = useState([]);
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.get("/roles");
      setRoles(data.roles || []);
      setAllPermissions(data.permissions || []);
      setDraft(Object.fromEntries((data.roles || []).map((r) => [r.role, [...r.permissions]])));
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load roles and permissions."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visiblePermissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allPermissions;
    return allPermissions.filter(
      (p) => p.toLowerCase().includes(q) || (DESCRIPTIONS[p] || "").toLowerCase().includes(q)
    );
  }, [allPermissions, search]);

  const groups = useMemo(() => {
    const byGroup = new Map();
    for (const perm of visiblePermissions) {
      const group = perm.split(":")[0];
      if (!byGroup.has(group)) byGroup.set(group, []);
      byGroup.get(group).push(perm);
    }
    return GROUP_ORDER.filter((g) => byGroup.has(g)).map((g) => [g, byGroup.get(g)]);
  }, [visiblePermissions]);

  const changedRoles = roles.filter((r) => r.editable && !setsEqual(draft[r.role], r.permissions));
  const customizedCount = roles.filter((r) => r.customized).length;

  const toggle = (role, permission) => {
    if (!canManage || saving) return;
    setNotice("");
    setDraft((current) => {
      const set = new Set(current[role] || []);
      if (set.has(permission)) set.delete(permission);
      else set.add(permission);
      return { ...current, [role]: [...set] };
    });
  };

  const resetRoleToDefaults = (roleSummary) => {
    if (!canManage || saving) return;
    setNotice("");
    setDraft((current) => ({ ...current, [roleSummary.role]: [...roleSummary.defaults] }));
  };

  const discard = () => {
    setNotice("");
    setDraft(Object.fromEntries(roles.map((r) => [r.role, [...r.permissions]])));
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      for (const roleSummary of changedRoles) {
        await api.put(`/roles/${roleSummary.role}/permissions`, { permissions: draft[roleSummary.role] });
      }
      setNotice(
        `Permissions saved for ${changedRoles.map((r) => prettyEnum(r.role)).join(", ")}. Server enforcement is immediate; signed-in users pick up new bundles on next refresh/sign-in.`
      );
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to save permissions."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Roles & Permissions"
        subtitle="What each role is allowed to do across DPCRIS. Toggle a bundle, then Save — changes apply immediately and are written to the audit trail. MACRA Admin always holds every permission and cannot be edited."
        actions={
          <button type="button" onClick={load} className={cx("inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60", FOCUS_RING)} disabled={loading}>
            <RotateCcw size={16} aria-hidden="true" className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={load} />
      <Notice>{notice || null}</Notice>
      {!canManage && !loading ? (
        <p className="mt-4 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800" role="status">
          You can view this matrix. Only MACRA admins with <strong>roles:manage</strong> can change permission bundles.
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <StatCard icon={ShieldCheck} label="Roles" value={roles.length || "—"} sub="Fixed set of system roles" />
        <StatCard icon={KeyRound} label="Permissions" value={allPermissions.length || "—"} sub="Granular actions across modules" />
        <StatCard icon={SlidersHorizontal} label="Customised roles" value={customizedCount} sub="Bundles differing from system defaults" />
      </div>

      <div className="mt-4 max-w-md">
        <Field label="Filter permissions">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true" />
            <input
              className={cx(inputCls, "pl-9")}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or description…"
              aria-label="Filter permissions"
            />
          </div>
        </Field>
      </div>

      {loading ? (
        <Spinner label="Loading roles and permissions…" />
      ) : (
        <div className={cx(cardCls, "mt-4 overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-white text-left">
                  <th scope="col" className="sticky left-0 top-0 z-20 min-w-[260px] bg-white px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-600">
                    Permission
                  </th>
                  {roles.map((roleSummary) => (
                    <th key={roleSummary.role} scope="col" className="sticky top-0 z-10 min-w-[132px] bg-white px-3 py-3 text-center align-top">
                      <span className="block text-xs font-bold uppercase tracking-wide text-gray-900">{prettyEnum(roleSummary.role)}</span>
                      <span className="mt-0.5 block text-[11px] font-medium normal-case tracking-normal text-gray-600">
                        {roleSummary.userCount} user{roleSummary.userCount === 1 ? "" : "s"}
                      </span>
                      {roleSummary.customized ? (
                        <span className="mt-1.5 inline-block">
                          <Badge tone="warning" dot>
                            Custom
                          </Badge>
                        </span>
                      ) : null}
                      {canManage && roleSummary.editable && !setsEqual(draft[roleSummary.role], roleSummary.defaults) ? (
                        <button
                          type="button"
                          onClick={() => resetRoleToDefaults(roleSummary)}
                          className={cx("mx-auto mt-1.5 flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-macra-redDark hover:bg-gray-100", FOCUS_RING)}
                        >
                          <RotateCcw size={12} aria-hidden="true" /> Reset
                        </button>
                      ) : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map(([group, perms]) => (
                  <Fragment key={group}>
                    <tr key={`group-${group}`} className="bg-gray-50">
                      <td colSpan={roles.length + 1} className="border-y border-gray-200 px-4 py-2 text-xs font-bold uppercase tracking-wide text-gray-700">
                        {GROUP_LABELS[group] || prettyEnum(group)}
                      </td>
                    </tr>
                    {perms.map((perm) => {
                      const action = perm.split(":")[1] || "";
                      return (
                        <tr key={perm} className="border-b border-gray-100 hover:bg-gray-50/60">
                          <td className="sticky left-0 bg-white px-4 py-2.5 align-middle">
                            <span className="block font-medium text-gray-900">{ACTION_LABELS[action] || prettyEnum(action)}</span>
                            <span className="block font-mono text-[11px] text-gray-500">{perm}</span>
                            {DESCRIPTIONS[perm] ? <span className="mt-0.5 block text-xs leading-snug text-gray-600">{DESCRIPTIONS[perm]}</span> : null}
                          </td>
                          {roles.map((roleSummary) => {
                            const on = (draft[roleSummary.role] || []).includes(perm);
                            if (!roleSummary.editable) {
                              return (
                                <td key={roleSummary.role} className="bg-gray-50 px-3 py-2.5 text-center align-middle">
                                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gray-200 text-gray-600" title="MACRA Admin always has every permission">
                                    <Lock size={13} aria-hidden="true" />
                                    <span className="sr-only">Always granted (super-admin)</span>
                                  </span>
                                </td>
                              );
                            }
                            return (
                              <td key={roleSummary.role} className="px-3 py-2.5 text-center align-middle">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={on}
                                  aria-label={`${prettyEnum(roleSummary.role)}: ${perm}`}
                                  disabled={!canManage || saving}
                                  onClick={() => toggle(roleSummary.role, perm)}
                                  className={cx(
                                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50",
                                    FOCUS_RING,
                                    on ? "bg-macra-redDark" : "bg-gray-300 hover:bg-gray-400"
                                  )}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={cx("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", on && "translate-x-5")}
                                  />
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
                {!visiblePermissions.length ? (
                  <tr>
                    <td colSpan={roles.length + 1} className="px-4 py-10 text-center text-sm text-gray-600">
                      No permissions match “{search}”.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {changedRoles.length ? (
        <div className="sticky bottom-4 z-30 mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-macra-charcoal px-4 py-3 text-white shadow-2xl">
          <p className="min-w-0 flex-1 text-sm" role="status">
            <strong>
              {changedRoles.length} role{changedRoles.length === 1 ? "" : "s"} changed
            </strong>{" "}
            — {changedRoles.map((r) => prettyEnum(r.role)).join(", ")}
          </p>
          <button
            type="button"
            onClick={discard}
            disabled={saving}
            className={cx("inline-flex min-h-11 items-center rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/15 disabled:opacity-60", FOCUS_RING)}
          >
            Discard
          </button>
          <button type="button" onClick={save} disabled={saving} className={cx(btnPrimary, "justify-center")}>
            {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null} Save changes
          </button>
        </div>
      ) : null}
    </>
  );
}
