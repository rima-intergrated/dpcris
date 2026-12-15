import multer from "multer";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * In-memory CSV upload for the Layer 3 bulk importer.
 * Files are parsed and validated in-request; nothing is persisted to disk here.
 */
const csvFilter = (req, file, cb) => {
  const name = (file.originalname || "").toLowerCase();
  const mime = (file.mimetype || "").toLowerCase();
  const ok =
    name.endsWith(".csv") ||
    mime.includes("csv") ||
    mime === "text/plain" ||
    mime === "application/vnd.ms-excel";
  if (!ok) return cb(new ApiError(400, "Only .csv files are supported for bulk import"));
  return cb(null, true);
};

export const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: csvFilter,
}).single("file");

/**
 * Complaint evidence uploads (Layer 5 viewer / Layer 4 consumer evidence).
 * Kept in memory here; the complaint controller persists to UPLOAD_DIR,
 * hashes the bytes (SHA-256) and records metadata in ComplaintEvidence.
 */
const evidenceFilter = (req, file, cb) => {
  const mime = (file.mimetype || "").toLowerCase();
  const ok =
    mime.startsWith("image/") ||
    mime === "application/pdf" ||
    mime === "text/plain";
  if (!ok) return cb(new ApiError(400, "Evidence must be an image, PDF, or text file"));
  return cb(null, true);
};

export const uploadEvidence = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: evidenceFilter,
}).single("file");
