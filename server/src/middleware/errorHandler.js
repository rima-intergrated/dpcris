import { ApiError } from "../utils/ApiError.js";

export function notFound(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, req, res, next) {
  // Mongoose duplicate key
  if (err?.code === 11000) {
    return res.status(409).json({
      error: { message: "Duplicate record", details: err.keyValue },
    });
  }

  // Mongoose validation
  if (err?.name === "ValidationError") {
    return res.status(400).json({
      error: { message: "Validation error", details: err.message },
    });
  }

  const status = err.statusCode || err.status || 500;
  const message = status >= 500 && process.env.NODE_ENV === "production"
    ? "Internal server error"
    : err.message || "Internal server error";

  if (process.env.NODE_ENV !== "test" && status >= 500) {
    console.error(err);
  }

  res.status(status).json({
    error: {
      message,
      // Machine-readable codes (SESSION_INVALID, LICENSE_INVALID, ...) let
      // clients react programmatically (e.g. token refresh on 401).
      ...(err.code && typeof err.code === "string" ? { code: err.code } : {}),
      ...(err.details ? { details: err.details } : {}),
    },
  });
}
