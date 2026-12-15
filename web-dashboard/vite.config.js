import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev proxy: the dashboard calls relative /api/v1 routes (see src/services/api.js),
// Vite forwards them to the DPCRIS API so no CORS juggling is needed locally.
const apiTarget = process.env.VITE_API_PROXY_TARGET || "http://localhost:4000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
});
