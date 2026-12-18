import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";
import { isDuplicateKeyError } from "./sanitize";

interface ErrorEnvelope {
  success: false;
  message: string;
  errors?: Array<{ path: string; message: string }>;
}

function sendError(res: Response, status: number, body: ErrorEnvelope): void {
  res.status(status).json(body);
}

/** Friendly 409 message for unique-index collisions not mapped by a service. */
function duplicateMessage(error: { keyPattern?: Record<string, unknown>; keyValue?: Record<string, unknown> }): string {
  const keys = Object.keys(error.keyPattern ?? error.keyValue ?? {});
  if (keys.length === 0) return "A record with these details already exists.";
  if (keys.includes("email")) return "An account with this email already exists.";
  if (keys.includes("slug")) return "A department with this slug already exists.";
  if (keys.includes("name")) return "A record with this name already exists.";
  if (keys.includes("appointmentId")) return "A review for this appointment already exists.";
  if (keys.includes("bookingRef") || keys.includes("transactionId")) {
    return "A payment reference conflict occurred. Please try again.";
  }
  return "A record with these details already exists.";
}

/**
 * Central error handler — always emits `{ success: false, message, errors? }`.
 * Internal details and stack traces are never sent to clients in production.
 */
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Response already started (e.g. PDF streaming error mid-flight).
  if (res.headersSent) {
    res.end();
    return;
  }

  if (error instanceof ApiError) {
    sendError(res, error.statusCode, {
      success: false,
      message: error.message,
      ...(error.errors ? { errors: error.errors } : {}),
    });
    return;
  }

  if (error instanceof ZodError) {
    const errors = error.issues.map((issue) => ({
      path: issue.path.length > 0 ? issue.path.join(".") : "body",
      message: issue.message,
    }));
    sendError(res, 400, {
      success: false,
      message: errors[0]?.message ?? "Validation failed.",
      errors,
    });
    return;
  }

  if (error instanceof multer.MulterError) {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Image must be 5 MB or smaller."
        : "Invalid image upload. Please choose a single image file.";
    sendError(res, 400, { success: false, message });
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    const errors = Object.values(error.errors).map((item) => ({
      path: item.path,
      message: item.message,
    }));
    sendError(res, 400, {
      success: false,
      message: errors[0]?.message ?? "Validation failed.",
      errors,
    });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    sendError(res, 400, {
      success: false,
      message: "Invalid identifier supplied in the request.",
    });
    return;
  }

  if (isDuplicateKeyError(error)) {
    sendError(res, 409, {
      success: false,
      message: duplicateMessage(error as { keyPattern?: Record<string, unknown>; keyValue?: Record<string, unknown> }),
    });
    return;
  }

  // Body-parser errors (malformed JSON, oversized payloads).
  if (typeof error === "object" && error !== null && "type" in error) {
    const type = (error as { type?: unknown }).type;
    if (type === "entity.parse.failed") {
      sendError(res, 400, { success: false, message: "Invalid JSON payload." });
      return;
    }
    if (type === "entity.too.large") {
      sendError(res, 413, { success: false, message: "Request body is too large." });
      return;
    }
  }

  if (error instanceof SyntaxError && "body" in error) {
    sendError(res, 400, { success: false, message: "Invalid JSON payload." });
    return;
  }

  // Unknown / unexpected error: log server-side only outside production.
  if (!env.IS_PRODUCTION && !env.IS_TEST) {
    console.error("[vonmed] unhandled error:", error instanceof Error ? error.message : error);
  }

  sendError(res, 500, {
    success: false,
    message: "An unexpected error occurred. Please try again later.",
  });
}
