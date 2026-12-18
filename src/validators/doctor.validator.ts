import { z } from "zod";
import {
  dateStringSchema,
  emptyToUndefined,
  objectIdSchema,
  optionalSearchSchema,
  paginationFields,
} from "./common";

const countSchema = (label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: `${label} must be a number.` })
      .int(`${label} must be a whole number.`)
      .min(0, `${label} cannot be negative.`)
      .max(1_000_000, `${label} is too large.`)
      .optional()
  );

export const doctorListQuerySchema = z.object({
  search: optionalSearchSchema,
  department: z
    .preprocess(
      emptyToUndefined,
      z.string().trim().toLowerCase().max(80, "Department filter is too long.").optional()
    ),
  location: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(100, "Location filter is too long.").optional()
  ),
  minFee: countSchema("Minimum fee"),
  maxFee: countSchema("Maximum fee"),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(["rating", "fee_asc", "fee_desc", "experience"], {
      errorMap: () => ({ message: "Sort must be rating, fee_asc, fee_desc or experience." }),
    }).optional()
  ),
  verified: z.preprocess(
    emptyToUndefined,
    z
      .enum(["true", "false"], {
        errorMap: () => ({ message: "Verified filter must be true or false." }),
      })
      .transform((value) => value === "true")
      .optional()
  ),
  page: z.coerce
    .number({ invalid_type_error: "Page must be a number." })
    .int("Page must be a whole number.")
    .min(1, "Page must be at least 1.")
    .default(1),
  limit: z.coerce
    .number({ invalid_type_error: "Limit must be a number." })
    .int("Limit must be a whole number.")
    .min(1, "Limit must be at least 1.")
    .max(24, "Limit cannot exceed 24.")
    .default(9),
});

export const featuredDoctorsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1.")
    .max(12, "Limit cannot exceed 12.")
    .default(6),
});

export const doctorSlotsQuerySchema = z.object({
  date: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
});

export const doctorIdParamSchema = z.object({
  id: objectIdSchema("doctor id"),
});

export const paginationQuerySchema = z.object({
  ...paginationFields,
});

export type DoctorListQuery = z.infer<typeof doctorListQuerySchema>;
export type FeaturedDoctorsQuery = z.infer<typeof featuredDoctorsQuerySchema>;
export type DoctorSlotsQuery = z.infer<typeof doctorSlotsQuerySchema>;
