import { OperatorFieldConfig } from "../models/OperatorFieldConfig.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Configurable field-capture options per operator (branches, service types,
 * weight bands) so field agents can maintain the chip/dropdown choices in
 * their app instead of hardcoded lists. Defaults below apply until an
 * operator saves its own configuration.
 */
export const DEFAULT_FIELD_CONFIG = {
  branches: [
    { name: "Lilongwe Post Office", district: "Lilongwe" },
    { name: "Blantyre Post Office", district: "Blantyre" },
    { name: "Mzuzu Post Office", district: "Mzuzu" },
    { name: "Zomba Post Office", district: "Zomba" },
    { name: "Dedza Post Office", district: "Dedza" },
    { name: "Kasungu Post Office", district: "Kasungu" },
  ],
  serviceTypes: ["STANDARD", "EXPRESS", "SAME_DAY", "OVERNIGHT", "ECONOMY"],
  weightBands: ["0-1kg", "1-5kg", "5-10kg", "10-20kg"],
};

const MAX = { branches: 50, serviceTypes: 20, weightBands: 20 };

function badRequest(message) {
  return new ApiError(400, message);
}

const cleanString = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/** Validate + normalise a submitted configuration (throws ApiError 400). */
export function normalizeFieldConfig(input = {}) {
  const branchesRaw = Array.isArray(input.branches) ? input.branches : DEFAULT_FIELD_CONFIG.branches;
  const serviceRaw = Array.isArray(input.serviceTypes) ? input.serviceTypes : DEFAULT_FIELD_CONFIG.serviceTypes;
  const weightRaw = Array.isArray(input.weightBands) ? input.weightBands : DEFAULT_FIELD_CONFIG.weightBands;

  if (branchesRaw.length > MAX.branches) throw badRequest(`At most ${MAX.branches} branches are allowed`);
  if (serviceRaw.length > MAX.serviceTypes) throw badRequest(`At most ${MAX.serviceTypes} service types are allowed`);
  if (weightRaw.length > MAX.weightBands) throw badRequest(`At most ${MAX.weightBands} weight bands are allowed`);

  const seenBranches = new Set();
  const branches = [];
  for (const entry of branchesRaw) {
    const name = cleanString(typeof entry === "string" ? entry : entry?.name);
    if (!name) throw badRequest("Every branch needs a name");
    if (name.length > 120) throw badRequest("Branch names must be 120 characters or fewer");
    if (seenBranches.has(name.toLowerCase())) continue;
    seenBranches.add(name.toLowerCase());
    branches.push({ name, district: cleanString(typeof entry === "object" ? entry?.district : "") });
  }
  if (!branches.length) throw badRequest("At least one branch is required");

  const normalizeList = (list, label) => {
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      const value = cleanString(entry);
      if (!value) continue;
      if (value.length > 40) throw badRequest(`${label} entries must be 40 characters or fewer`);
      if (seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      out.push(value);
    }
    if (!out.length) throw badRequest(`At least one ${label.toLowerCase()} entry is required`);
    return out;
  };

  return {
    branches,
    serviceTypes: normalizeList(serviceRaw, "Service type"),
    weightBands: normalizeList(weightRaw, "Weight band"),
  };
}

/** Effective options for an operator: saved config, or the defaults. */
export async function getFieldConfig(operatorId) {
  if (!operatorId) throw badRequest("Field options are per operator: pass operatorId");
  const doc = await OperatorFieldConfig.findOne({ operatorId }).lean();
  if (!doc) return { ...DEFAULT_FIELD_CONFIG, customized: false, updatedAt: null };
  return {
    branches: doc.branches || [],
    serviceTypes: doc.serviceTypes || [],
    weightBands: doc.weightBands || [],
    customized: true,
    updatedAt: doc.updatedAt,
  };
}

export async function updateFieldConfig(operatorId, input, actorUserId) {
  if (!operatorId) throw badRequest("Field options are per operator: pass operatorId");
  const normalized = normalizeFieldConfig(input);
  const doc = await OperatorFieldConfig.findOneAndUpdate(
    { operatorId },
    { ...normalized, updatedBy: actorUserId || null },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return {
    branches: doc.branches,
    serviceTypes: doc.serviceTypes,
    weightBands: doc.weightBands,
    customized: true,
    updatedAt: doc.updatedAt,
  };
}

export async function resetFieldConfig(operatorId) {
  if (operatorId) await OperatorFieldConfig.deleteOne({ operatorId });
  return { ...DEFAULT_FIELD_CONFIG, customized: false, updatedAt: null };
}
