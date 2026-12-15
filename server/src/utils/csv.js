/**
 * Minimal RFC-4180-style CSV parser (no external dependency).
 * Handles quoted fields, escaped quotes ("") and CRLF line endings.
 * Returns raw rows; header normalization is left to callers/service layer.
 */
export function parseCsv(text) {
  const input = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let field = "";
  let row = [];
  let inQuotes = false;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    // Skip fully-empty trailing rows.
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      pushField();
    } else if (ch === "\n") {
      pushRow();
    } else if (ch === "\r") {
      // handled by \n or EOF
      if (input[i + 1] !== "\n") pushRow();
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) pushRow();
  return rows;
}

export function normalizeHeader(header) {
  return String(header ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

export function parseCsvWithHeaders(text) {
  const rawRows = parseCsv(text);
  if (rawRows.length === 0) return { headers: [], rows: [] };
  const headers = rawRows[0].map(normalizeHeader);
  const rows = rawRows.slice(1).map((values, index) => {
    const record = {};
    headers.forEach((header, idx) => {
      record[header] = (values[idx] ?? "").trim();
    });
    return { rowNumber: index + 2, values: record };
  });
  return { headers, rows };
}

export function parseBoolean(value) {
  if (typeof value === "boolean") return value;
  const normalised = String(value ?? "").trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(normalised)) return true;
  if (["false", "0", "no", "n", ""].includes(normalised)) return false;
  return undefined; // invalid — caller surfaces a validation error
}
