import type { Response } from "express";

/**
 * Every successful JSON response uses the Vonmed envelope:
 * `{ success: true, data: ... }`.
 */
export function sendResponse<T>(
  res: Response,
  statusCode: number,
  data: T,
  message?: string
): Response {
  return res.status(statusCode).json({
    success: true,
    ...(message ? { message } : {}),
    data,
  });
}
