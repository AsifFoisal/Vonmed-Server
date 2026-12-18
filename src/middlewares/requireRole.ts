import type { NextFunction, Request, Response } from "express";
import { MESSAGES, type Role } from "../types/domain";
import { ApiError } from "../utils/ApiError";

/** Gate a route to one or more authenticated roles. Must run after `auth`. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, MESSAGES.FORBIDDEN_ROLE));
    }
    return next();
  };
}
