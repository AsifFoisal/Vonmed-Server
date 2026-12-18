import { z } from "zod";
import {
  DATE_STRING_REGEX,
  PASSWORD_MESSAGE,
  PASSWORD_REGEX,
  TIME_STRING_REGEX,
} from "../types/domain";
import { isValidDateString, isValidTimeString } from "../utils/dates";

export const objectIdSchema = (label = "identifier") =>
  z
    .string({ required_error: `${label} is required.`, invalid_type_error: `${label} must be a string.` })
    .trim()
    .regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label}.`);

export const emailSchema = z
  .string({ required_error: "Email is required." })
  .trim()
  .toLowerCase()
  .min(1, "Email is required.")
  .max(160, "Email is too long.")
  .email("Please provide a valid email address.");

export const passwordSchema = z
  .string({ required_error: "Password is required." })
  .min(1, "Password is required.")
  .max(128, "Password is too long.")
  .regex(PASSWORD_REGEX, PASSWORD_MESSAGE);

export const nameSchema = z
  .string({ required_error: "Name is required." })
  .trim()
  .min(2, "Name must be at least 2 characters.")
  .max(80, "Name must be 80 characters or fewer.");

export const dateStringSchema = z
  .string({ required_error: "Date is required." })
  .trim()
  .refine((value) => DATE_STRING_REGEX.test(value) && isValidDateString(value), {
    message: "Date must be a valid YYYY-MM-DD date.",
  });

export const timeStringSchema = z
  .string({ required_error: "Time is required." })
  .trim()
  .refine((value) => TIME_STRING_REGEX.test(value) && isValidTimeString(value), {
    message: "Time must be in 24-hour HH:mm format.",
  });

/** Optional absolute http(s) URL; empty string is allowed to clear a value. */
export const optionalUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long.")
  .refine((value) => value === "" || /^https?:\/\/[^\s]+$/i.test(value), {
    message: "Must be a valid http(s) URL.",
  });

export const paginationFields = {
  page: z.coerce
    .number({ invalid_type_error: "Page must be a number." })
    .int("Page must be a whole number.")
    .min(1, "Page must be at least 1.")
    .default(1),
  limit: z.coerce
    .number({ invalid_type_error: "Limit must be a number." })
    .int("Limit must be a whole number.")
    .min(1, "Limit must be at least 1.")
    .max(100, "Limit cannot exceed 100.")
    .default(10),
};

export const idParamSchema = z.object({
  id: objectIdSchema("id"),
});

export const doctorIdParamSchema = z.object({
  doctorId: objectIdSchema("doctor id"),
});

/** Optional trim helper for query strings. */
export const optionalSearchSchema = z
  .string()
  .trim()
  .max(100, "Search query must be 100 characters or fewer.")
  .optional()
  .transform((value) => (value ? value : undefined));

/** Empty string -> undefined (for optional query/body string fields). */
export function emptyToUndefined(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}
