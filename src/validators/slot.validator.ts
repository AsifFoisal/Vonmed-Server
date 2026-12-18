import { z } from "zod";
import { SLOT_MODES } from "../types/domain";
import { todayDhaka } from "../utils/dates";
import { dateStringSchema, timeStringSchema } from "./common";

const slotFeeSchema = z
  .number({ required_error: "Fee is required.", invalid_type_error: "Fee must be a number." })
  .int("Fee must be a whole number.")
  .min(1, "Fee must be greater than 0.")
  .max(1_000_000, "Fee is too large.");

/**
 * Unknown keys (including any client-supplied doctorId / doctorName /
 * clinicName) are stripped by Zod; identity always comes from req.user.
 */
export const createSlotSchema = z
  .object({
    date: dateStringSchema,
    startTime: timeStringSchema,
    endTime: timeStringSchema,
    fee: slotFeeSchema,
    mode: z.enum(SLOT_MODES, {
      errorMap: () => ({ message: "Mode must be in-person or online." }),
    }),
  })
  .refine((value) => value.date >= todayDhaka(), {
    path: ["date"],
    message: "Date cannot be in the past.",
  })
  .refine((value) => value.endTime > value.startTime, {
    path: ["endTime"],
    message: "End time must be after start time.",
  });

export const updateSlotSchema = z
  .object({
    date: dateStringSchema.optional(),
    startTime: timeStringSchema.optional(),
    endTime: timeStringSchema.optional(),
    fee: slotFeeSchema.optional(),
    mode: z
      .enum(SLOT_MODES, {
        errorMap: () => ({ message: "Mode must be in-person or online." }),
      })
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

export const slotsMineQuerySchema = z
  .object({
    from: dateStringSchema.optional(),
    to: dateStringSchema.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "The end date must be on or after the start date.",
  });

export type CreateSlotInput = z.infer<typeof createSlotSchema>;
export type UpdateSlotInput = z.infer<typeof updateSlotSchema>;
