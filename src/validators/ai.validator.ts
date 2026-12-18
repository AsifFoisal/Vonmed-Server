import { z } from "zod";
import { AI_DEPARTMENT_FALLBACK_SLUG, URGENCY_LEVELS } from "../types/domain";

export const aiChatRequestSchema = z
  .object({
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"], {
            errorMap: () => ({ message: "Message role must be user or assistant." }),
          }),
          content: z
            .string({ required_error: "Message content is required." })
            .trim()
            .min(1, "Message content cannot be empty.")
            .max(2000, "Each message must be 2000 characters or fewer."),
        })
      )
      .min(1, "At least one message is required.")
      .max(12, "A maximum of 12 messages is allowed."),
  })
  .superRefine((value, ctx) => {
    const last = value.messages[value.messages.length - 1];
    if (!last || last.role !== "user") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["messages"],
        message: "The last message must be from the user.",
      });
    }
  });

/** Shape we expect Gemini to return as strict JSON. */
export const aiModelOutputSchema = z.object({
  reply: z.string().trim().min(1, "Reply is required.").max(4000),
  departmentSlugs: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  urgency: z.enum(URGENCY_LEVELS).default("low"),
});

export const FALLBACK_AI_REPLY =
  "I'm sorry, I couldn't fully process that just now. Could you share your main symptom and how long you've had it? A General Medicine specialist can assess you safely. If your symptoms feel severe or urgent, please call 999 or go to the nearest emergency department.";

export const FALLBACK_AI_DEPARTMENT_SLUG = AI_DEPARTMENT_FALLBACK_SLUG;

export type AiChatRequestInput = z.infer<typeof aiChatRequestSchema>;
export type AiModelOutput = z.infer<typeof aiModelOutputSchema>;
