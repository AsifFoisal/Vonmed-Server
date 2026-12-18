import type { ApiFieldError } from "../types/auth";

/** Operational error with an HTTP status code and optional field-level errors. */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly errors?: ApiFieldError[];
  readonly isOperational = true;

  constructor(statusCode: number, message: string, errors?: ApiFieldError[]) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    if (errors && errors.length > 0) this.errors = errors;
    Error.captureStackTrace?.(this, ApiError);
  }

  static badRequest(message: string, errors?: ApiFieldError[]): ApiError {
    return new ApiError(400, message, errors);
  }

  static unauthorized(message = "Authentication required. Please sign in to continue."): ApiError {
    return new ApiError(401, message);
  }

  static forbidden(message = "You do not have permission to access this resource."): ApiError {
    return new ApiError(403, message);
  }

  static notFound(message = "The requested resource was not found."): ApiError {
    return new ApiError(404, message);
  }

  static conflict(message: string): ApiError {
    return new ApiError(409, message);
  }

  static tooMany(message = "Too many requests. Please try again later."): ApiError {
    return new ApiError(429, message);
  }
}
