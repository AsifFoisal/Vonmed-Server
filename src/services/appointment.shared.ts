import mongoose, { type FilterQuery, type PopulateOptions, type SortOrder, type Types } from "mongoose";
import { Appointment, Payment, Slot, type IAppointment } from "../models";
import { isFutureDhakaDateTime } from "../utils/dates";
import {
  serializeAppointment,
  serializeSlot,
} from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type LeanRecord = Record<string, any>;

/** Populates the doctor card fields used across appointment responses. */
export const APPOINTMENT_DOCTOR_POPULATE: PopulateOptions = {
  path: "doctorId",
  select: "name image doctorProfile",
  populate: {
    path: "doctorProfile.department",
    select: "name",
  },
};

/** Populates the patient identity fields (never password or internals). */
export const APPOINTMENT_PATIENT_POPULATE: PopulateOptions = {
  path: "patientId",
  select: "name image phone email",
};

export const APPOINTMENT_POPULATES: PopulateOptions[] = [
  APPOINTMENT_DOCTOR_POPULATE,
  APPOINTMENT_PATIENT_POPULATE,
];

/** Safely read an ObjectId (or populated document) as a string. */
export function idString(value: unknown): string {
  if (!value) return "";
  if (typeof value === "object" && "_id" in (value as Record<string, unknown>)) {
    return String((value as { _id: unknown })._id);
  }
  return String(value);
}

/**
 * Batch-load the latest Payment document for each appointment id using a
 * single aggregation (sort newest first, take `$first` per appointment).
 */
export async function getLatestPaymentsByAppointmentIds(
  appointmentIds: Array<Types.ObjectId | string>
): Promise<Map<string, LeanRecord>> {
  const map = new Map<string, LeanRecord>();
  if (appointmentIds.length === 0) return map;

  const objectIds = appointmentIds.map(
    (id) => new mongoose.Types.ObjectId(String(id))
  );

  const rows = await Payment.aggregate<LeanRecord>([
    { $match: { appointmentId: { $in: objectIds } } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $group: { _id: "$appointmentId", latest: { $first: "$$ROOT" } } },
    { $replaceRoot: { newRoot: "$latest" } },
  ]);

  for (const row of rows) {
    map.set(String(row.appointmentId), row);
  }
  return map;
}

/** Serialize a batch of populated appointment documents with payment summaries. */
export async function serializeAppointments(
  docs: LeanRecord[]
): Promise<LeanRecord[]> {
  const payments = await getLatestPaymentsByAppointmentIds(
    docs.map((doc) => String(doc._id))
  );
  return docs.map((doc) =>
    serializeAppointment(doc, payments.get(String(doc._id)) ?? null)
  );
}

/** Load one populated appointment plus its latest payment (or null). */
export async function findAppointmentPopulated(
  appointmentId: string
): Promise<{ doc: LeanRecord; payment: LeanRecord | null } | null> {
  const doc = await Appointment.findById(appointmentId)
    .populate(APPOINTMENT_DOCTOR_POPULATE)
    .populate(APPOINTMENT_PATIENT_POPULATE)
    .lean();
  if (!doc) return null;
  const payments = await getLatestPaymentsByAppointmentIds([String(doc._id)]);
  return {
    doc: doc as unknown as LeanRecord,
    payment: payments.get(String(doc._id)) ?? null,
  };
}

export interface AppointmentListOptions {
  filter: FilterQuery<IAppointment>;
  sort: Record<string, SortOrder>;
  skip: number;
  limit: number;
}

/** Shared paginated list loader used by patient/operator/admin queues. */
export async function queryAppointmentList(options: AppointmentListOptions) {
  const [docs, total] = await Promise.all([
    Appointment.find(options.filter)
      .sort(options.sort)
      .skip(options.skip)
      .limit(options.limit)
      .populate(APPOINTMENT_DOCTOR_POPULATE)
      .populate(APPOINTMENT_PATIENT_POPULATE)
      .lean(),
    Appointment.countDocuments(options.filter),
  ]);
  return {
    docs: docs as unknown as LeanRecord[],
    total,
  };
}

/**
 * Side effects shared by every cancellation path (patient, operator, admin):
 * - Release a future slot back to `open` (only when it is still `booked`).
 * - Void any still-pending payment attempt; paid/refunded records are untouched.
 */
export async function releaseBookingResources(appointment: LeanRecord): Promise<void> {
  if (
    isFutureDhakaDateTime(
      String(appointment.date),
      String(appointment.startTime)
    )
  ) {
    await Slot.updateOne(
      { _id: appointment.slotId, status: "booked" },
      { $set: { status: "open" } }
    );
  }
  await Payment.updateMany(
    { appointmentId: appointment._id, status: "pending" },
    { $set: { status: "cancelled" } }
  );
}

export { serializeSlot };
