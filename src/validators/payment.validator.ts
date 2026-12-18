import { z } from "zod";
import { objectIdSchema } from "./common";

export const initPaymentSchema = z.object({
  appointmentId: objectIdSchema("appointment id"),
});

/**
 * SSLCommerz POSTs application/x-www-form-urlencoded payloads with many
 * gateway-specific fields. We validate the fields we rely on and pass through
 * the rest (still sanitized by the global input sanitizer) for validation calls.
 */
export const paymentCallbackSchema = z
  .object({
    tran_id: z
      .string({ required_error: "Missing transaction reference." })
      .trim()
      .min(1, "Missing transaction reference.")
      .max(200),
    val_id: z.string().trim().max(300).optional(),
    amount: z.string().trim().max(40).optional(),
    currency: z.string().trim().max(10).optional(),
    status: z.string().trim().max(60).optional(),
    value_a: z.string().trim().max(100).optional(),
    value_b: z.string().trim().max(100).optional(),
  })
  .passthrough();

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

export const contactTicketSchema = z.object({
  name: z
    .string({ required_error: "Name is required." })
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: z
    .string({ required_error: "Email is required." })
    .trim()
    .toLowerCase()
    .min(1, "Email is required.")
    .max(160, "Email is too long.")
    .email("Please provide a valid email address."),
  phone: z
    .string()
    .trim()
    .max(30, "Phone number must be 30 characters or fewer.")
    .optional(),
  subject: z
    .string({ required_error: "Subject is required." })
    .trim()
    .min(3, "Subject must be at least 3 characters.")
    .max(120, "Subject must be 120 characters or fewer."),
  message: z
    .string({ required_error: "Message is required." })
    .trim()
    .min(10, "Please share at least 10 characters so our team can help.")
    .max(2000, "Message must be 2000 characters or fewer."),
});

export type InitPaymentInput = z.infer<typeof initPaymentSchema>;
export type PaymentCallbackInput = z.infer<typeof paymentCallbackSchema>;
export type SavedDoctorInput = z.infer<typeof savedDoctorSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
export type ContactTicketInput = z.infer<typeof contactTicketSchema>;
