import { z } from "zod";
import { ROLES, VERIFICATION_STATUSES } from "../types/domain";
import {
  dateStringSchema,
  emptyToUndefined,
  nameSchema,
  optionalSearchSchema,
  paginationFields,
} from "./common";

export const adminDoctorsQuerySchema = z.object({
  status: z.preprocess(
    emptyToUndefined,
    z
      .enum(VERIFICATION_STATUSES, {
        errorMap: () => ({ message: "Status must be pending, approved or rejected." }),
      })
      .default("pending")
  ),
  search: optionalSearchSchema,
  page: paginationFields.page,
  limit: paginationFields.limit,
});

export const adminVerifyDoctorSchema = z
  .object({
    status: z.enum(["approved", "rejected"], {
      errorMap: () => ({ message: "Status must be approved or rejected." }),
    }),
    feedback: z
      .string()
      .trim()
      .max(500, "Feedback must be 500 characters or fewer.")
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.status === "rejected" && !value.feedback) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["feedback"],
        message: "Feedback is required when rejecting a doctor application.",
      });
    }
  });

export const adminBadgeSchema = z.object({
  verifiedBadge: z.boolean({
    required_error: "verifiedBadge is required.",
    invalid_type_error: "verifiedBadge must be true or false.",
  }),
});

export const adminUsersQuerySchema = z.object({
  role: z.preprocess(
    emptyToUndefined,
    z
      .enum(ROLES, {
        errorMap: () => ({ message: "Role must be user, operator or admin." }),
      })
      .optional()
  ),
  search: optionalSearchSchema,
  page: paginationFields.page,
  limit: paginationFields.limit,
});

export const adminSuspendUserSchema = z.object({
  isSuspended: z.boolean({
    required_error: "isSuspended is required.",
    invalid_type_error: "isSuspended must be true or false.",
  }),
});

export const adminRoleSchema = z.object({
  role: z.enum(ROLES, {
    errorMap: () => ({ message: "Role must be user, operator or admin." }),
  }),
});

export const adminTransactionsQuerySchema = z
  .object({
    status: z.preprocess(
      emptyToUndefined,
      z
        .enum(["pending", "paid", "failed", "cancelled", "refunded"], {
          errorMap: () => ({ message: "Invalid payment status filter." }),
        })
        .optional()
    ),
    from: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
    to: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
    search: optionalSearchSchema,
    page: paginationFields.page,
    limit: paginationFields.limit,
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "The end date must be on or after the start date.",
  });

export const adminAppointmentsQuerySchema = z.object({
  status: z.preprocess(
    emptyToUndefined,
    z
      .enum(["pending", "confirmed", "in-progress", "completed", "cancelled"], {
        errorMap: () => ({ message: "Invalid appointment status filter." }),
      })
      .optional()
  ),
  date: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
  page: paginationFields.page,
  limit: paginationFields.limit,
});

export const adminContactTicketsQuerySchema = z.object({
  status: z.preprocess(
    emptyToUndefined,
    z
      .enum(["new", "resolved"], {
        errorMap: () => ({ message: "Status must be new or resolved." }),
      })
      .optional()
  ),
});

export const adminContactTicketUpdateSchema = z.object({
  status: z.enum(["new", "resolved"], {
    errorMap: () => ({ message: "Status must be new or resolved." }),
  }),
});

/* -------------------------------------------------------------------------- */
/* Departments                                                                 */
/* -------------------------------------------------------------------------- */

const departmentSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(80, "Slug must be 80 characters or fewer.")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug may only contain lowercase letters, numbers and hyphens.");

export const createDepartmentSchema = z.object({
  name: nameSchema,
  slug: z.preprocess(emptyToUndefined, departmentSlugSchema.optional()),
  icon: z
    .string({ required_error: "Icon is required." })
    .trim()
    .min(1, "Icon is required.")
    .max(60, "Icon must be 60 characters or fewer."),
  description: z
    .string({ required_error: "Description is required." })
    .trim()
    .min(5, "Description must be at least 5 characters.")
    .max(1200, "Description must be 1200 characters or fewer."),
  isActive: z.boolean().optional().default(true),
});

export const updateDepartmentSchema = z
  .object({
    name: nameSchema.optional(),
    slug: z.preprocess(emptyToUndefined, departmentSlugSchema.optional()),
    icon: z.string().trim().min(1, "Icon is required.").max(60, "Icon must be 60 characters or fewer.").optional(),
    description: z
      .string()
      .trim()
      .min(5, "Description must be at least 5 characters.")
      .max(1200, "Description must be 1200 characters or fewer.")
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

export type AdminDoctorsQuery = z.infer<typeof adminDoctorsQuerySchema>;
export type AdminVerifyDoctorInput = z.infer<typeof adminVerifyDoctorSchema>;
export type AdminBadgeInput = z.infer<typeof adminBadgeSchema>;
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminSuspendInput = z.infer<typeof adminSuspendUserSchema>;
export type AdminRoleInput = z.infer<typeof adminRoleSchema>;
export type AdminTransactionsQuery = z.infer<typeof adminTransactionsQuerySchema>;
export type AdminAppointmentsQuery = z.infer<typeof adminAppointmentsQuerySchema>;
export type AdminContactTicketsQuery = z.infer<typeof adminContactTicketsQuerySchema>;
export type AdminContactTicketUpdateInput = z.infer<typeof adminContactTicketUpdateSchema>;
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
