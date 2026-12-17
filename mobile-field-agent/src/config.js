import Constants from "expo-constants";

/**
 * API base URL resolution (first match wins):
 * 1. EXPO_PUBLIC_API_BASE_URL — baked at build time from EAS profile env
 *    (see eas.json; this is the production path, e.g. the Vercel domain).
 * 2. app.json -> expo.extra.apiBaseUrl (dev on a physical device: LAN IP).
 * 3. Android-emulator default (10.0.2.2:4000).
 */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  Constants.expoConfig?.extra?.apiBaseUrl ||
  "http://10.0.2.2:4000/api/v1";
