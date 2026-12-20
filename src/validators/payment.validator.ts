import { z } from "zod";
import { objectIdSchema } from "./common";

export const initPaymentSchema = z.object({
  appointmentId: objectIdSchema("appointment id"),
});

/** Client sync-confirm after Stripe redirects back to the success page. */
export const confirmPaymentSchema = z.object({
  sessionId: z
    .string({
      required_error: "Missing checkout session reference.",
      invalid_type_error: "Missing checkout session reference.",
    })
    .trim()
    .min(1, "Missing checkout session reference.")
    .max(300, "Invalid checkout session reference.")
    .regex(/^cs_(?:test|live)_[A-Za-z0-9_]+$/, "Invalid checkout session reference."),
});

export const savedDoctorSchema = z.object({
  doctorId: objectIdSchema("doctor id"),
});

export const reviewSchema = z.object({
  appointmentId: objectIdSchema("appointment id"),
  rating: z
    .number({ required_error: "Rating is required.", invalid_type_error: "Rating must be a number." })
    .int("Rating must be a whole number.")
    .min(1, "Rating must be between 1 and 5.")
    .max(5, "Rating must be between 1 and 5."),
  comment: z
    .string({ required_error: "Comment is required." })
    .trim()
    .min(1, "Please write a short comment.")
    .max(500, "Comment must be 500 characters or fewer."),
});

export type InitPaymentInput = z.infer<typeof initPaymentSchema>;
export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;
export type SavedDoctorInput = z.infer<typeof savedDoctorSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
