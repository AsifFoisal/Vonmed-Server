import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError";

/** Any unmatched route returns the standard JSON error envelope. */
export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}
