import { z } from "zod";
import {
  emptyToUndefined,
  nameSchema,
  objectIdSchema,
  optionalUrlSchema,
  passwordSchema,
} from "./common";

export const doctorProfileUpdateSchema = z.object({
  department: objectIdSchema("department id").optional(),
  licenseNumber: z
    .string()
    .trim()
    .max(60, "License number must be 60 characters or fewer.")
    .optional(),
  licenseDocumentUrl: optionalUrlSchema.optional(),
  clinicName: z
    .string()
    .trim()
    .max(160, "Clinic name must be 160 characters or fewer.")
    .optional(),
  experienceYears: z
    .number({ invalid_type_error: "Experience must be a number." })
    .int("Experience must be a whole number.")
    .min(0, "Experience cannot be negative.")
    .max(70, "Experience cannot exceed 70 years.")
    .optional(),
  fee: z
    .number({ invalid_type_error: "Fee must be a number." })
    .int("Fee must be a whole number.")
    .min(0, "Fee cannot be negative.")
    .max(1_000_000, "Fee is too large.")
    .optional(),
  conditionsTreated: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Condition cannot be empty.")
        .max(80, "Each condition must be 80 characters or fewer.")
    )
    .max(30, "You can list up to 30 conditions.")
    .optional(),
});

export const updateProfileSchema = z.object({
  name: nameSchema.optional(),
  phone: z
    .string()
    .trim()
    .max(30, "Phone number must be 30 characters or fewer.")
    .optional(),
  bio: z.string().trim().max(300, "Bio must be 300 characters or fewer.").optional(),
  location: z
    .string()
    .trim()
    .max(120, "Location must be 120 characters or fewer.")
    .optional(),
  image: optionalUrlSchema.optional(),
  doctorProfile: doctorProfileUpdateSchema.optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z
    .string({ required_error: "Current password is required." })
    .min(1, "Current password is required."),
  newPassword: passwordSchema,
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type DoctorProfileUpdateInput = z.infer<typeof doctorProfileUpdateSchema>;

// Keep helper import referenced for future optional fields.
void emptyToUndefined;
