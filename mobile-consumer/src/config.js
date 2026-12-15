import Constants from "expo-constants";

/**
 * API base URL: app.json -> expo.extra.apiBaseUrl.
 * Default targets the Android emulator (10.0.2.2:4000). For a physical phone,
 * set extra.apiBaseUrl to your dev machine LAN IP or a hosted https API.
 */
export const API_BASE_URL =
  Constants.expoConfig?.extra?.apiBaseUrl || "http://10.0.2.2:4000/api/v1";
