import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, RefreshCw, Send, UserPlus } from "lucide-react";
import ShareLinkPanel from "../components/ShareLinkPanel";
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
} from "../components/ui";

const ALL_ROLES = ["MACRA_ADMIN", "MACRA_OFFICER", "OPERATOR_ADMIN", "FIELD_AGENT", "CONSUMER"];

export default function Users() {
  const { user: currentUser, hasRole, canPermission } = useAuth();
  const isMacra = hasRole("MACRA_ADMIN", "MACRA_OFFICER");
  const isOperatorAdmin = hasRole("OPERATOR_ADMIN");
  const canWrite = canPermission("users:write");

  const [rows, setRows] = useState([]);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [roleFilter, setRoleFilter] = useState(isOperatorAdmin ? "FIELD_AGENT" : "");
  const [statusFilter, setStatusFilter] = useState("");
  const [operatorFilter, setOperatorFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [share, setShare] = useState(null); // { link, kindLabel, email, phone, expiresAt }
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    staffCode: "",
    role: "FIELD_AGENT",
    operatorId: "",
  });

  const operatorById = useMemo(
    () => Object.fromEntries(operators.map((operatorOption) => [String(operatorOption._id), operatorOption])),
    [operators]
  );
  const ownOperator = currentUser?.operatorId ? operatorById[String(currentUser.operatorId)] : null;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page: 1, limit: 100 };
      if (roleFilter) params.role = roleFilter;
      if (statusFilter) params.status = statusFilter;
      if (isMacra && operatorFilter) params.operatorId = operatorFilter;
      const [usersData, operatorsData] = await Promise.all([
        api.get("/users", params),
        isMacra ? api.get("/operators", { limit: 100 }).catch(() => null) : Promise.resolve(null),
      ]);
      setRows(usersData.data || []);
      if (operatorsData) setOperators(operatorsData.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load users."));
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter, operatorFilter, isMacra]);

  useEffect(() => {
    load();
  }, [load]);

  // Operator admins only ever see FIELD_AGENT rows in their tenant (server enforces; this also tidies the view).
  const visibleRows = isOperatorAdmin ? rows.filter((userRow) => userRow.role === "FIELD_AGENT") : rows;

  const roleOptions = useMemo(() => {
    if (isOperatorAdmin) return ["FIELD_AGENT"];
    if (hasRole("MACRA_OFFICER")) return ALL_ROLES.filter((role) => role !== "MACRA_ADMIN" && role !== "MACRA_OFFICER");
    return ALL_ROLES;
  }, [isOperatorAdmin, hasRole]);

  const needsOperator = form.role === "OPERATOR_ADMIN" || form.role === "FIELD_AGENT";

  const setFormField = (fieldName) => (event) =>
    setForm((currentForm) => ({ ...currentForm, [fieldName]: event.target.value }));

  const submitCreate = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone || undefined,
        staffCode: form.staffCode || undefined,
        role: form.role,
      };
      if (needsOperator && isMacra) body.operatorId = form.operatorId;
      const data = await api.post("/users", body);
      setNotice(`Created ${data.user.email} (${prettyEnum(data.user.role)}) — pending invite. Share the invite link with them.`);
      setCreateOpen(false);
      setForm({ fullName: "", email: "", phone: "", staffCode: "", role: "FIELD_AGENT", operatorId: "" });
      if (data.inviteLink) {
        openShare({ link: data.inviteLink, kindLabel: "Invite", userRow: data.user, expiresAt: data.inviteExpiresAt });
      }
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to create user."));
    } finally {
      setBusy(false);
    }
  };

  const canManageRow = (userRow) => {
    if (!canWrite || userRow._id === currentUser?._id) return false;
    if (isOperatorAdmin) return userRow.role === "FIELD_AGENT";
    if (hasRole("MACRA_OFFICER") && (userRow.role === "MACRA_ADMIN" || userRow.role === "MACRA_OFFICER")) return false;
    return true;
  };

  const openShare = ({ link, kindLabel, userRow, expiresAt }) => {
    setShare({ link, kindLabel, email: userRow.email, phone: userRow.phone || "", expiresAt });
  };

  const resendInvite = async (userRow) => {
    setActionBusyId(userRow._id);
    setError("");
    try {
      const data = await api.post(`/users/${userRow._id}/resend-invite`, {});
      openShare({ link: data.inviteLink, kindLabel: "Invite", userRow: data.user, expiresAt: data.inviteExpiresAt });
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to resend the invite."));
    } finally {
      setActionBusyId(null);
    }
  };

  const sendResetLink = async (userRow) => {
    setActionBusyId(userRow._id);
    setError("");
    try {
      const data = await api.post(`/users/${userRow._id}/reset-password-link`, {});
      openShare({ link: data.resetLink, kindLabel: "Password reset", userRow: data.user, expiresAt: data.resetExpiresAt });
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to generate a reset link."));
    } finally {
      setActionBusyId(null);
    }
  };

  const toggleStatus = async (userRow) => {
    const suspending = userRow.status === "ACTIVE";
    if (!window.confirm(`${suspending ? "Suspend" : "Reactivate"} ${userRow.email}?`)) return;
    setError("");
    setNotice("");
    try {
      const data = await api.post(`/users/${userRow._id}/${suspending ? "suspend" : "reactivate"}`, {});
      setNotice(`${data.user.email} is now ${data.user.status}.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to update user status."));
    }
  };

  return (
    <>
      <PageHeader
        title={isOperatorAdmin ? "My Team" : "Users & Access"}
        subtitle={
          isOperatorAdmin
            ? "Field agents for your organisation only. Your tenant is fixed to your account — you cannot create MACRA or other operator accounts."
            : "Accounts across all operators and MACRA. Every create, suspension and reactivation is written to the audit log."
        }
        actions={
          <>
            <button onClick={load} className={btnGhost} disabled={loading}>
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            {canWrite ? (
              <button onClick={() => setCreateOpen(true)} className={btnPrimary}>
                <UserPlus size={16} /> New user
              </button>
            ) : null}
          </>
        }
      />

      <ErrorBanner message={error} onRetry={load} />
      {notice ? (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-800">{notice}</p>
      ) : null}

      <div className={cx(cardCls, "mb-4 flex flex-wrap items-end gap-3 p-4")}>
        <div className="min-w-44">
          <Field label="Role">
            <select className={inputCls} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">All roles</option>
              {(isOperatorAdmin ? ["FIELD_AGENT"] : ALL_ROLES).map((roleOption) => (
                <option key={roleOption} value={roleOption}>{prettyEnum(roleOption)}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="min-w-44">
          <Field label="Status">
            <select className={inputCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              <option>PENDING</option>
              <option>ACTIVE</option>
              <option>SUSPENDED</option>
              <option>DISABLED</option>
            </select>
          </Field>
        </div>
        {isMacra ? (
          <div className="min-w-52 flex-1">
            <Field label="Operator">
              <select className={inputCls} value={operatorFilter} onChange={(e) => setOperatorFilter(e.target.value)}>
                <option value="">All operators (incl. MACRA)</option>
                {operators.map((operatorOption) => (
                  <option key={operatorOption._id} value={operatorOption._id}>
                    {operatorOption.code} — {operatorOption.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        ) : null}
      </div>

      {loading ? (
        <Spinner label="Loading users…" />
      ) : (
        <div className={cx(cardCls, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
                  <th className="px-4 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Organisation</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Last login</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((userRow) => {
                  const rowOperator = userRow.operatorId ? operatorById[String(userRow.operatorId)] : null;
                  return (
                    <tr key={userRow._id} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-gray-900">{userRow.fullName}</span>
                        {userRow.staffCode ? <span className="block text-[11px] text-gray-400">{userRow.staffCode}</span> : null}
                        <span className="block text-xs text-gray-600">{userRow.email}</span>
                        {userRow.phone ? <span className="block text-xs text-gray-400">{userRow.phone}</span> : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={userRow.role.startsWith("MACRA") ? "ink" : "muted"}>{prettyEnum(userRow.role)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {rowOperator ? `${rowOperator.code} — ${rowOperator.name}` : userRow.role.startsWith("MACRA") ? "MACRA" : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={userRow.status === "ACTIVE" ? "success" : userRow.status === "PENDING" ? "warning" : "danger"} dot>{prettyEnum(userRow.status)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{dateTime(userRow.lastLoginAt)}</td>
                      <td className="px-4 py-3 text-right">
                        {canManageRow(userRow) ? (
                          <div className="flex flex-wrap justify-end gap-2">
                            {userRow.status === "PENDING" ? (
                              <button onClick={() => resendInvite(userRow)} className={btnGhost} disabled={actionBusyId === userRow._id}>
                                <Send size={14} /> {actionBusyId === userRow._id ? "Sending…" : "Resend invite"}
                              </button>
                            ) : (
                              <>
                                <button onClick={() => sendResetLink(userRow)} className={btnGhost} disabled={actionBusyId === userRow._id}>
                                  <KeyRound size={14} /> Reset link
                                </button>
                                <button
                                  onClick={() => toggleStatus(userRow)}
                                  className={userRow.status === "ACTIVE" ? btnDanger : btnGhost}
                                >
                                  {userRow.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                                </button>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!visibleRows.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-gray-600">
                      No users match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={isOperatorAdmin ? "Add field agent" : "Create user"}
        footer={
          <>
            <button onClick={() => setCreateOpen(false)} className={btnGhost}>Cancel</button>
            <button onClick={submitCreate} className={btnPrimary} disabled={busy}>
              {busy ? "Creating…" : "Create user"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Full name">
            <input className={inputCls} value={form.fullName} onChange={setFormField("fullName")} placeholder="e.g. Thoko Banda" />
          </Field>
          <Field label="Email">
            <input className={inputCls} type="email" value={form.email} onChange={setFormField("email")} placeholder="name@operator.mw" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone (optional)">
              <input className={inputCls} value={form.phone} onChange={setFormField("phone")} placeholder="+265 …" />
            </Field>
            <Field label="Staff code (optional)">
              <input className={inputCls} value={form.staffCode} onChange={setFormField("staffCode")} placeholder="e.g. MPS-AG-014" />
            </Field>
          </div>
          <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">
            No password is set here. We generate a secure, single-use invite link — share it with the user
            (copy, email, WhatsApp or SMS) and they choose their own password. The account stays
            <strong> pending</strong> and cannot sign in until they do.
          </p>
          <Field label="Role">
            <select className={inputCls} value={form.role} onChange={setFormField("role")} disabled={isOperatorAdmin}>
              {roleOptions.map((roleOption) => (
                <option key={roleOption} value={roleOption}>{prettyEnum(roleOption)}</option>
              ))}
            </select>
          </Field>
          {needsOperator && isOperatorAdmin ? (
            <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">
              Organisation: <strong>{ownOperator ? `${ownOperator.code} — ${ownOperator.name}` : "Your organisation (fixed)"}</strong>
            </p>
          ) : null}
          {needsOperator && isMacra ? (
            <Field label="Operator">
              <select className={inputCls} value={form.operatorId} onChange={setFormField("operatorId")}>
                <option value="">Select an operator…</option>
                {operators.map((operatorOption) => (
                  <option key={operatorOption._id} value={operatorOption._id}>
                    {operatorOption.code} — {operatorOption.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(share)}
        onClose={() => setShare(null)}
        title={share ? `${share.kindLabel} link` : "Share link"}
        footer={
          <button onClick={() => setShare(null)} className={btnGhost}>Done</button>
        }
      >
        {share ? <ShareLinkPanel {...share} /> : null}
      </Modal>
    </>
  );
}
