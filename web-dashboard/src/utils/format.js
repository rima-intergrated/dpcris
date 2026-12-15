export const mwk = (n) =>
  new Intl.NumberFormat("en-MW", {
    style: "currency",
    currency: "MWK",
    maximumFractionDigits: 0,
  }).format(Number(n) || 0);

export const mwkCompact = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1_000_000) return `MWK ${(v / 1_000_000).toFixed(1)}m`;
  if (Math.abs(v) >= 1_000) return `MWK ${(v / 1_000).toFixed(1)}k`;
  return mwk(v);
};

export const num = (n) => new Intl.NumberFormat("en-MW").format(Number(n) || 0);

export const pct = (n) => (n == null || Number.isNaN(Number(n)) ? "—" : `${Number(n).toFixed(1)}%`);

export const dateTime = (d) =>
  d
    ? new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(d))
    : "—";

export const dateOnly = (d) =>
  d
    ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(d))
    : "—";

export const timeAgo = (d) => {
  if (!d) return "—";
  const diff = Date.now() - new Date(d).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
};

export const prettyEnum = (s) =>
  String(s || "—")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const cx = (...parts) => parts.filter(Boolean).join(" ");

export const truncateId = (id) => (id ? String(id).slice(-6) : "—");
