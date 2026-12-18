import type { Request } from "express";
import type { HydratedDocument } from "mongoose";
import type { IUser } from "../models/User";
import { ApiError } from "./ApiError";

export type AuthUserDocument = HydratedDocument<IUser>;

/**
 * Returns the authenticated user attached by the `auth` middleware.
 * Throws 401 if a route somehow reaches a controller without authentication.
 */
export function getAuthUser(req: Request): AuthUserDocument {
  if (!req.user) {
    throw ApiError.unauthorized();
  }
  return req.user;
}

/** Convert Express params/query ids, throwing a clean 400 when malformed. */
export function requireObjectIdParam(value: unknown, label = "id"): string {
  if (typeof value !== "string" || !/^[0-9a-fA-F]{24}$/.test(value)) {
    throw ApiError.badRequest(`Invalid ${label}.`);
  }
  return value;
}
