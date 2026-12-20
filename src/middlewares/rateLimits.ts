import rateLimit from "express-rate-limit";
import type { Request, Response } from "express";
import { env } from "../config/env";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

function tooManyRequests(_req: Request, res: Response): void {
  res.status(429).json({
    success: false,
    message: "Too many requests. Please wait a few minutes and try again.",
  });
}

/**
 * Rate limiters are disabled only under NODE_ENV=test so automated test suites
 * are deterministic; they are always active in development and production.
 */
const skipInTest = (): boolean => env.IS_TEST;

/** Global API ceiling: 300 requests / 15 minutes / IP. */
export const globalRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTest,
  handler: tooManyRequests,
});

/** Auth endpoints: 20 requests / 15 minutes / IP. */
export const authRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTest,
  handler: tooManyRequests,
});

/** AI chat endpoint: 30 requests / 15 minutes / IP. */
export const aiRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTest,
  handler: tooManyRequests,
});

/** Public signup avatar uploads: 20 requests / 15 minutes / IP. */
export const publicUploadRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTest,
  handler: tooManyRequests,
});
