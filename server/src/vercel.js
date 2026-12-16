import app from "./app.js";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";

/**
 * Vercel service entrypoint (see vercel.json: services.server.entrypoint).
 * The long-lived listener in server.js (app.listen + licensing-sync
 * interval) does not run on Vercel; instead each invocation awaits a
 * cached Mongoose connection and delegates to the same Express app.
 * Kept on globalThis so warm instances / double imports reuse one promise.
 */
const globalForDb = globalThis;
if (!globalForDb.__dpcrisDbPromise) globalForDb.__dpcrisDbPromise = null;

async function ensureDbConnection() {
  if (!globalForDb.__dpcrisDbPromise) {
    globalForDb.__dpcrisDbPromise = connectDB(env.mongoUri).catch((err) => {
      globalForDb.__dpcrisDbPromise = null; // allow the next invocation to retry
      throw err;
    });
  }
  return globalForDb.__dpcrisDbPromise;
}

export default async function handler(req, res) {
  try {
    await ensureDbConnection();
  } catch (err) {
    console.error("[vercel] database connection failed:", err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: { message: "Database unavailable" } });
    }
    return;
  }
  return app(req, res);
}
