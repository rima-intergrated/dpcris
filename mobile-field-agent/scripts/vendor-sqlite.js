/**
 * EAS build hook (eas-build-post-install): expo-sqlite 14.x downloads the
 * SQLite amalgamation from sqlite.org during the Android build, which is
 * unreachable from EAS builders ("Network is unreachable" in
 * :expo-sqlite:downloadSQLite). Point the Gradle download task at the
 * vendored copy committed in the project root instead.
 * Idempotent; no-ops (with a warning) if the upstream task changes.
 */
const fs = require("fs");
const path = require("path");

const appRoot = path.join(__dirname, "..");
const gradlePath = path.join(appRoot, "node_modules", "expo-sqlite", "android", "build.gradle");
const zipPath = path.join(appRoot, "sqlite-amalgamation-3450300.zip");

if (!fs.existsSync(zipPath)) {
  console.warn(`[vendor-sqlite] ${zipPath} not found — leaving download task unchanged`);
  process.exit(0);
}
if (!fs.existsSync(gradlePath)) {
  console.warn(`[vendor-sqlite] ${gradlePath} not found — skipping`);
  process.exit(0);
}

const content = fs.readFileSync(gradlePath, "utf8");
const remoteSrc = 'src("https://www.sqlite.org/2024/sqlite-amalgamation-${SQLITE_VERSION}.zip")';
// NOTE: src() must receive a URI — passing a raw File fails on current
// Gradle/download-plugin versions ("Download source must either be a URL,
// a URI, ..."), which is what broke the 2026-12-17 EAS build. Hence .toURI().
const localSrc = 'src(new File(projectDir, "../../../sqlite-amalgamation-${SQLITE_VERSION}.zip").toURI())';
const legacyLocalSrc = 'src(new File(projectDir, "../../../sqlite-amalgamation-${SQLITE_VERSION}.zip"))';

if (content.includes(localSrc)) {
  console.log("[vendor-sqlite] expo-sqlite download already redirected to vendored zip");
  process.exit(0);
}
if (content.includes(legacyLocalSrc)) {
  fs.writeFileSync(gradlePath, content.replace(legacyLocalSrc, localSrc));
  console.log("[vendor-sqlite] migrated vendored-zip redirect to URI form");
  process.exit(0);
}
if (!content.includes(remoteSrc)) {
  console.warn("[vendor-sqlite] remote SQLite download not found (expo-sqlite upgraded?) — skipping");
  process.exit(0);
}

fs.writeFileSync(gradlePath, content.replace(remoteSrc, localSrc));
console.log("[vendor-sqlite] expo-sqlite now uses vendored sqlite-amalgamation zip");
