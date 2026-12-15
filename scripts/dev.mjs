import { spawn } from "node:child_process";

/**
 * Root `npm run dev`: starts the API server and the web dashboard together.
 * Ctrl+C stops both. For a single side use `npm run dev:server` / `dev:web`.
 */
const commands = [
  ["server", "npm run dev --prefix server"],
  ["web-dashboard", "npm run dev --prefix web-dashboard"],
];

const children = [];

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(code);
}

for (const [label, command] of commands) {
  const child = spawn(command, {
    shell: true,
    stdio: "inherit",
    env: process.env,
  });
  child.on("error", (err) => {
    console.error(`[dev] failed to start ${label}:`, err.message);
    shutdown(1);
  });
  child.on("exit", (code) => {
    if (code !== null && code !== 0) {
      console.error(`[dev] ${label} exited with code ${code}; stopping the other process.`);
      shutdown(code);
    }
  });
  children.push(child);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
