import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { User } from "../models/User";
import { MESSAGES } from "../types/domain";
import type { JwtPayload } from "../types/auth";
import { ApiError } from "../utils/ApiError";

function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

/**
 * Verify `Authorization: Bearer <jwt>` (HS256), load the current user from
 * MongoDB and attach it to `req.user`. Suspended accounts are rejected
 * immediately even if they still hold a valid token.
 */
export async function auth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      throw ApiError.unauthorized("Authentication required. Please sign in to continue.");
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ["HS256"],
      }) as JwtPayload;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw ApiError.unauthorized("Your session has expired. Please sign in again.");
      }
      throw ApiError.unauthorized("Invalid authentication token. Please sign in again.");
    }

    if (!decoded || typeof decoded.id !== "string") {
      throw ApiError.unauthorized("Invalid authentication token. Please sign in again.");
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      throw ApiError.unauthorized("Your account could not be found. Please sign in again.");
    }
    if (user.isSuspended) {
      throw new ApiError(403, MESSAGES.SUSPENDED);
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Optional authentication for public endpoints that enhance their response
 * for signed-in admins (e.g. `GET /api/departments` including hidden items).
 * Never throws on missing/invalid tokens.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as JwtPayload;
    if (decoded && typeof decoded.id === "string") {
      const user = await User.findById(decoded.id);
      if (user && !user.isSuspended) req.user = user;
    }
  } catch {
    // Ignore invalid tokens on public routes and treat as anonymous.
  }
  return next();
}
