import { z } from "zod";
import { REGISTERABLE_ROLES } from "../types/domain";
import { emailSchema, nameSchema, optionalUrlSchema, passwordSchema } from "./common";

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(REGISTERABLE_ROLES, {
    errorMap: () => ({ message: "Role must be either user or operator." }),
  }).default("user"),
  /** Optional ImgBB URL returned by POST /api/uploads/signup-avatar. */
  image: optionalUrlSchema.optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ required_error: "Password is required." }).min(1, "Password is required."),
});

export const googleAuthSchema = z.object({
  credential: z
    .string({ required_error: "Google credential is required." })
    .trim()
    .min(1, "Google credential is required.")
    .max(4096, "Google credential is too long."),
  role: z
    .enum(REGISTERABLE_ROLES, {
      errorMap: () => ({ message: "Role must be either user or operator." }),
    })
    .optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
