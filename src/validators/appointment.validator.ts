import { z } from "zod";
import { APPOINTMENT_STATUSES } from "../types/domain";
import {
  dateStringSchema,
  emptyToUndefined,
  objectIdSchema,
  paginationFields,
} from "./common";

export const createAppointmentSchema = z.object({
  slotId: objectIdSchema("slot id"),
  symptoms: z
    .string()
    .trim()
    .max(500, "Symptoms must be 500 characters or fewer.")
    .optional(),
});

export const appointmentListQuerySchema = z.object({
  status: z.preprocess(
    emptyToUndefined,
    z
      .enum([...APPOINTMENT_STATUSES, "upcoming"], {
        errorMap: () => ({ message: "Invalid appointment status filter." }),
      })
      .optional()
  ),
  date: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
  page: paginationFields.page,
  limit: paginationFields.limit,
});

export const operatorAppointmentsQuerySchema = z.object({
  date: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
  status: z.preprocess(
    emptyToUndefined,
    z
      .enum(APPOINTMENT_STATUSES, {
        errorMap: () => ({ message: "Invalid appointment status filter." }),
      })
      .optional()
  ),
  page: paginationFields.page,
  limit: paginationFields.limit,
});

export const cancelAppointmentSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(300, "Cancellation reason must be 300 characters or fewer.")
    .optional(),
});

export const updateAppointmentStatusSchema = z.object({
  status: z.enum(APPOINTMENT_STATUSES, {
    errorMap: () => ({ message: "Invalid appointment status." }),
  }),
  cancelReason: z
    .string()
    .trim()
    .max(300, "Cancellation reason must be 300 characters or fewer.")
    .optional(),
  /** Accepted alias used by the existing client; canonical field is cancelReason. */
  reason: z
    .string()
    .trim()
    .max(300, "Cancellation reason must be 300 characters or fewer.")
    .optional(),
});

export const updateAttendanceSchema = z.object({
  attendance: z.enum(["present", "absent"], {
    errorMap: () => ({ message: "Attendance must be present or absent." }),
  }),
});

const medicationSchema = z.object({
  name: z
    .string({ required_error: "Medication name is required." })
    .trim()
    .min(1, "Medication name is required.")
    .max(120, "Medication name must be 120 characters or fewer."),
  dosage: z
    .string({ required_error: "Dosage is required." })
    .trim()
    .min(1, "Dosage is required.")
    .max(120, "Dosage must be 120 characters or fewer."),
  frequency: z
    .string({ required_error: "Frequency is required." })
    .trim()
    .min(1, "Frequency is required.")
    .max(120, "Frequency must be 120 characters or fewer."),
  duration: z
    .string({ required_error: "Duration is required." })
    .trim()
    .min(1, "Duration is required.")
    .max(120, "Duration must be 120 characters or fewer."),
});

export const upsertPrescriptionSchema = z.object({
  medications: z
    .array(medicationSchema)
    .min(1, "At least one medication is required.")
    .max(10, "You can add up to 10 medications."),
  advice: z
    .string()
    .trim()
    .max(600, "Advice must be 600 characters or fewer.")
    .optional(),
  notes: z
    .string()
    .trim()
    .max(400, "Notes must be 400 characters or fewer.")
    .optional(),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;
export type OperatorAppointmentsQuery = z.infer<typeof operatorAppointmentsQuerySchema>;
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;
export type UpsertPrescriptionInput = z.infer<typeof upsertPrescriptionSchema>;
