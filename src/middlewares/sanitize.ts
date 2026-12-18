import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { env } from "../config/env";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips MongoDB operator keys (`$...`) and dotted keys (`.`)
 * from plain objects/arrays. Buffers, Dates and class instances are preserved.
 */
export function sanitizeMongoInput<T>(value: T, depth = 0): T {
  if (depth > 20) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMongoInput(item, depth + 1)) as unknown as T;
  }
  if (!isPlainObject(value)) return value;

  const clean: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key.startsWith("$") || key.includes(".")) continue;
    clean[key] = sanitizeMongoInput(entry, depth + 1);
  }
  return clean as T;
}

/**
 * Express middleware: sanitize body, query and any already-present params so
 * client-supplied keys can never be interpreted as MongoDB operators.
 */
export function sanitizeRequest(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizeMongoInput(req.body);
  }
  if (req.query && typeof req.query === "object") {
    try {
      req.query = sanitizeMongoInput(req.query) as unknown as Request["query"];
    } catch {
      // Some Express versions expose req.query as a getter-only property.
    }
  }
  if (req.params && typeof req.params === "object") {
    req.params = sanitizeMongoInput(req.params);
  }
  next();
}

/**
 * Route-level companion middleware: Express populates `req.params` after the
 * router matches, so routers mount this immediately before handlers.
 */
export function sanitizeRouteParams(req: Request, _res: Response, next: NextFunction): void {
  if (req.params && typeof req.params === "object") {
    req.params = sanitizeMongoInput(req.params);
  }
  next();
}

export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/** Centralized logging guard: never print credential values. */
export function safeErrorLog(error: unknown): void {
  if (env.IS_TEST || env.IS_PRODUCTION) return;
  if (error instanceof mongoose.Error) {
    console.error("[vonmed] mongoose error:", error.message);
  }
}
