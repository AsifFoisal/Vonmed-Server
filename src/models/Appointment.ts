import mongoose, { Schema, type Model, type Types } from "mongoose";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  APPOINTMENT_PAYMENT_STATUSES,
  APPOINTMENT_STATUSES,
  ATTENDANCE_VALUES,
  CANCELLED_BY_ROLES,
  DATE_STRING_REGEX,
  SLOT_MODES,
  TIME_STRING_REGEX,
  type AppointmentPaymentStatus,
  type AppointmentStatus,
  type Attendance,
  type CancelledByRole,
  type SlotMode,
} from "../types/domain";

export interface IMedication {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
}

export interface IPrescription {
  medications: IMedication[];
  advice?: string;
  notes?: string;
}

export interface IAppointment {
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  slotId: Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  mode: SlotMode;
  fee: number;
  status: AppointmentStatus;
  paymentStatus: AppointmentPaymentStatus;
  symptoms?: string;
  attendance: Attendance;
  prescription?: IPrescription;
  cancelReason?: string;
  cancelledByRole?: CancelledByRole;
  createdAt: Date;
  updatedAt: Date;
}

const medicationSchema = new Schema<IMedication>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    dosage: { type: String, required: true, trim: true, maxlength: 120 },
    frequency: { type: String, required: true, trim: true, maxlength: 120 },
    duration: { type: String, required: true, trim: true, maxlength: 120 },
  },
  { _id: false }
);

const prescriptionSchema = new Schema<IPrescription>(
  {
    medications: {
      type: [medicationSchema],
      required: true,
      validate: {
        validator: (items: IMedication[]) => Array.isArray(items) && items.length > 0,
        message: "At least one medication is required.",
      },
    },
    advice: { type: String, trim: true, maxlength: 600 },
    notes: { type: String, trim: true, maxlength: 400 },
  },
  { _id: false }
);

const appointmentSchema = new Schema<IAppointment>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    slotId: { type: Schema.Types.ObjectId, ref: "Slot", required: true },
    date: { type: String, required: true, match: [DATE_STRING_REGEX, "Date must be YYYY-MM-DD."] },
    startTime: { type: String, required: true, match: [TIME_STRING_REGEX, "Time must be HH:mm."] },
    endTime: { type: String, required: true, match: [TIME_STRING_REGEX, "Time must be HH:mm."] },
    mode: { type: String, enum: SLOT_MODES, required: true },
    fee: { type: Number, required: true, min: 1, max: 1_000_000 },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: "pending", index: true },
    paymentStatus: {
      type: String,
      enum: APPOINTMENT_PAYMENT_STATUSES,
      default: "unpaid",
    },
    symptoms: { type: String, trim: true, maxlength: 500 },
    attendance: { type: String, enum: ATTENDANCE_VALUES, default: "unmarked" },
    prescription: { type: prescriptionSchema, default: undefined },
    cancelReason: { type: String, trim: true, maxlength: 300 },
    cancelledByRole: { type: String, enum: CANCELLED_BY_ROLES },
  },
  { timestamps: true }
);

appointmentSchema.index({ doctorId: 1, date: 1 });
appointmentSchema.index({ patientId: 1, createdAt: -1 });
appointmentSchema.index({ slotId: 1 });
appointmentSchema.index({ slotId: 1, status: 1 });
appointmentSchema.index({ doctorId: 1, status: 1, date: 1 });

/**
 * Active-appointment uniqueness per slot is enforced in the booking service
 * (`appointments.service.ts`) with an atomic Slot claim plus an explicit
 * active-appointment check. This keeps the model portable across standalone
 * MongoDB deployments where partial unique indexes on `$in` statuses are not
 * available. See README "Booking concurrency".
 */
export const ACTIVE_APPOINTMENT_STATUS_LIST = ACTIVE_APPOINTMENT_STATUSES;

export const Appointment = mongoose.model<IAppointment>(
  "Appointment",
  appointmentSchema
) as Model<IAppointment>;
