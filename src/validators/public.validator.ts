import { z } from "zod";
import { emailSchema } from "./common";

/**
 * Optional query `limit` used by public listings. Keeps validation strict
 * while defaulting to the documented values.
 */
export const publicLimitQuerySchema = (defaultLimit: number, maxLimit: number) =>
  z.object({
    limit: z.coerce
      .number({ invalid_type_error: "Limit must be a number." })
      .int("Limit must be a whole number.")
      .min(1, "Limit must be at least 1.")
      .max(maxLimit, `Limit cannot exceed ${maxLimit}.`)
      .default(defaultLimit),
  });

export const contactTicketSchema = z.object({
  name: z
    .string({ required_error: "Name is required." })
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: emailSchema,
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

export type ContactTicketInput = z.infer<typeof contactTicketSchema>;
