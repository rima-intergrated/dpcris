import "dotenv/config";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { scheduleLicensingSync } from "./services/licensing.service.js";

async function start() {
  await connectDB(env.mongoUri);
  console.log("[db] connected");
  // Layer 3 mock: periodic MACRA licensing sync (30 min default).
  // Disable in production once the real licensing integration lands.
  if (env.licensingSyncMode === "mock") {
    scheduleLicensingSync();
    console.log("[licensing-sync] scheduled mock sync enabled");
  }
  app.listen(env.port, () => {
    console.log(`[dpcris-api] listening on http://localhost:${env.port}`);
    console.log(`[dpcris-api] docs: http://localhost:${env.port}/api/docs`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
