// Dynamic Expo config: the API base URL baked into a build comes from
// EXPO_PUBLIC_API_BASE_URL (set per-profile in eas.json for EAS builds, or in
// a local .env for `expo start`). Falls back to the app.json LAN dev URL so
// local Expo Go development keeps working unchanged.
module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...(config.extra || {}),
    apiBaseUrl:
      process.env.EXPO_PUBLIC_API_BASE_URL ||
      config.extra?.apiBaseUrl ||
      "http://10.0.2.2:4000/api/v1",
  },
});
