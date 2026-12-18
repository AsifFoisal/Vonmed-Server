import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError, type ZodTypeAny } from "zod";
import { ApiError } from "../utils/ApiError";

type RequestSource = "body" | "query" | "params";

/**
 * Validate and replace the selected request segment with the parsed, typed
 * value. Unknown keys are stripped by the Zod schemas (mass-assignment guard).
 */
export function validate(schema: ZodTypeAny, source: RequestSource = "body"): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const input =
      source === "body" ? req.body : source === "query" ? req.query : req.params;
    const result = schema.safeParse(input);

    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join(".") : source,
        message: issue.message,
      }));
      return next(new ApiError(400, errors[0]?.message ?? "Validation failed.", errors));
    }

    if (source === "body") {
      req.body = result.data;
    } else if (source === "query") {
      req.query = result.data as Request["query"];
    } else {
      req.params = result.data as Request["params"];
    }
    return next();
  };
}

/** Convert any unexpected ZodError into the standard 400 envelope. */
export function zodErrorToApiError(error: ZodError): ApiError {
  const errors = error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join(".") : "body",
    message: issue.message,
  }));
  return new ApiError(400, errors[0]?.message ?? "Validation failed.", errors);
}
