import { api } from "./api";
import { getCachedFieldConfig, saveCachedFieldConfig } from "../db/database";

/**
 * Field-capture options (branches / service types / weight bands), maintained
 * per operator through the app and cached in SQLite for offline capture.
 * Edits made offline are stored with a dirty flag and pushed on next connect
 * (see pushPendingFieldConfig, called from App.js when connectivity returns).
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

const normalize = (config) => ({
  branches: Array.isArray(config?.branches) && config.branches.length ? config.branches : DEFAULT_FIELD_CONFIG.branches,
  serviceTypes: Array.isArray(config?.serviceTypes) && config.serviceTypes.length ? config.serviceTypes : DEFAULT_FIELD_CONFIG.serviceTypes,
  weightBands: Array.isArray(config?.weightBands) && config.weightBands.length ? config.weightBands : DEFAULT_FIELD_CONFIG.weightBands,
});

/** Instant options for capture forms: cached config, else defaults. Never throws. */
export async function loadFieldConfig() {
  try {
    const cached = await getCachedFieldConfig();
    return { ...normalize(cached?.config), dirty: Boolean(cached?.dirty) };
  } catch {
    return { ...DEFAULT_FIELD_CONFIG, dirty: false };
  }
}

/** Pull the latest options from the server and cache them (skips when offline edits are pending). */
export async function refreshFieldConfig() {
  try {
    const cached = await getCachedFieldConfig();
    if (cached?.dirty) return normalize(cached.config);
    const remote = await api.get("/operators/field-config");
    const config = normalize(remote);
    await saveCachedFieldConfig(config, { dirty: false });
    return config;
  } catch {
    return null; // offline or server unavailable: cached/defaults remain in use
  }
}

/**
 * Save options. Tries the server immediately; when offline (or the upload
 * fails) the edit is cached with a dirty flag so capture keeps using it and
 * it is pushed automatically later. Returns { pending }.
 */
export async function saveFieldConfig(config) {
  const normalized = normalize(config);
  try {
    const saved = await api.put("/operators/field-config", normalized);
    await saveCachedFieldConfig(normalize(saved), { dirty: false });
    return { pending: false, config: normalize(saved) };
  } catch {
    await saveCachedFieldConfig(normalized, { dirty: true });
    return { pending: true, config: normalized };
  }
}

/** Push an offline edit (called on reconnect). Returns true when nothing is pending. */
export async function pushPendingFieldConfig() {
  const cached = await getCachedFieldConfig();
  if (!cached?.dirty) return true;
  try {
    const saved = await api.put("/operators/field-config", normalize(cached.config));
    await saveCachedFieldConfig(normalize(saved), { dirty: false });
    return true;
  } catch {
    return false;
  }
}

/** Discard the operator's customisation (server resets to defaults). */
export async function resetFieldConfig() {
  try {
    const remote = await api.post("/operators/field-config/reset", {});
    const config = normalize(remote);
    await saveCachedFieldConfig(config, { dirty: false });
    return { pending: false, config };
  } catch {
    await saveCachedFieldConfig(DEFAULT_FIELD_CONFIG, { dirty: true });
    return { pending: true, config: DEFAULT_FIELD_CONFIG };
  }
}
