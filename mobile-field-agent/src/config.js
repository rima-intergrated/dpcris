import Constants from "expo-constants";

/**
 * API base URL resolution:
 * 1. app.json -> expo.extra.apiBaseUrl (default Android emulator: 10.0.2.2:4000)
 * 2. Physical device: set extra.apiBaseUrl to your dev machine's LAN IP,
 *    e.g. http://192.168.1.10:4000/api/v1 (phone and laptop on same Wi-Fi),
 *    or an https tunnel/domain in production.
 */
export const API_BASE_URL =
  Constants.expoConfig?.extra?.apiBaseUrl || "http://10.0.2.2:4000/api/v1";
