import type { ClientSession, FilterQuery, SortOrder } from "mongoose";
import { runInTransaction } from "../config/db";
import {
  ACTIVE_APPOINTMENT_STATUS_LIST,
  Appointment,
  Slot,
  type IAppointment,
} from "../models";
import { MESSAGES, type AppointmentStatus } from "../types/domain";
import { ApiError } from "../utils/ApiError";
import type { AuthUserDocument } from "../utils/authUser";
import { isFutureDhakaDateTime } from "../utils/dates";
import { toObjectId } from "../utils/ids";
import { buildPaginationMeta, skipFor } from "../utils/pagination";
import type {
  AppointmentListQuery,
  CancelAppointmentInput,
  CreateAppointmentInput,
  OperatorAppointmentsQuery,
  UpdateAppointmentStatusInput,
  UpdateAttendanceInput,
  UpsertPrescriptionInput,
} from "../validators/appointment.validator";
import {
  findAppointmentPopulated,
  idString,
  queryAppointmentList,
  releaseBookingResources,
  serializeAppointments,
  APPOINTMENT_DOCTOR_POPULATE,
  APPOINTMENT_PATIENT_POPULATE,
  type LeanRecord,
} from "./appointment.shared";
import { serializeAppointment } from "./serializers";

const CANCEL_NOT_ALLOWED_MESSAGE =
  "Only pending appointments can be cancelled. Please contact support if you need help with this booking.";

/**
 * Book a consultation slot (Challenge 2).
 *
 * The Slot document is claimed atomically with
 * `findOneAndUpdate({ _id, status: "open" }, { $set: { status: "booked" } })`
 * so two concurrent patients can never both claim the same slot. On replica
 * set / Atlas deployments the claim and appointment insert run inside a
 * transaction; on standalone MongoDB the slot is compensated back to `open`
 * if the insert fails. Doctor, date, time, mode and fee are always copied from
 * the claimed slot — never accepted from the client.
 */
export async function bookAppointment(
  patientId: string,
  input: CreateAppointmentInput
) {
  const symptoms = input.symptoms?.trim() ? input.symptoms.trim() : undefined;

  const created = await runInTransaction(async (session?: ClientSession) => {
    const bind = <T extends { session(s: ClientSession | null): T }>(query: T): T =>
      session ? query.session(session) : query;

    const slot = await bind(Slot.findById(input.slotId)).lean();
    if (!slot) {
      throw ApiError.notFound("The selected consultation slot could not be found.");
    }
    if (slot.status !== "open") {
      throw ApiError.conflict(MESSAGES.SLOT_ALREADY_BOOKED);
    }
    if (!isFutureDhakaDateTime(slot.date, slot.startTime)) {
      throw ApiError.badRequest(
        "This consultation slot is in the past and can no longer be booked."
      );
    }

    // An active appointment must never coexist on the same slot.
    const activeExists = await bind(
      Appointment.exists({
        slotId: slot._id,
        status: { $in: ACTIVE_APPOINTMENT_STATUS_LIST },
      })
    );
    if (activeExists) {
      throw ApiError.conflict(MESSAGES.SLOT_ALREADY_BOOKED);
    }

    // Atomic claim: only one request can flip this slot from open to booked.
    const claimed = await bind(
      Slot.findOneAndUpdate(
        { _id: slot._id, status: "open" },
        { $set: { status: "booked" } },
        { new: true }
      )
    ).lean();
    if (!claimed) {
      throw ApiError.conflict(MESSAGES.SLOT_ALREADY_BOOKED);
    }

    const appointmentData = {
      patientId: toObjectId(patientId),
      doctorId: claimed.doctorId,
      slotId: claimed._id,
      date: claimed.date,
      startTime: claimed.startTime,
      endTime: claimed.endTime,
      mode: claimed.mode,
      fee: claimed.fee,
      status: "pending" as const,
      paymentStatus: "unpaid" as const,
      attendance: "unmarked" as const,
      ...(symptoms ? { symptoms } : {}),
    };

    if (!session) {
      // Standalone MongoDB fallback: no multi-document transaction available.
      try {
        return await Appointment.create(appointmentData);
      } catch (error) {
        // Compensate: reopen the slot only if this request left no active
        // appointment behind (and nobody else has booked it in the meantime).
        try {
          const activeOnSlot = await Appointment.exists({
            slotId: claimed._id,
            status: { $in: ACTIVE_APPOINTMENT_STATUS_LIST },
          });
          if (!activeOnSlot) {
            await Slot.updateOne(
              { _id: claimed._id, status: "booked" },
              { $set: { status: "open" } }
            );
          }
        } catch {
          // Best-effort compensation; the original failure is rethrown.
        }
        throw error;
      }
    }

    const [inserted] = await Appointment.create([appointmentData], { session });
    return inserted!;
  });

  const populated = await findAppointmentPopulated(String(created._id));
  const appointment = populated
    ? serializeAppointment(populated.doc, populated.payment)
    : serializeAppointment(created.toObject() as unknown as LeanRecord, null);

  // `_id` at the root keeps id extraction compatible with every client.
  return { appointment, _id: String(created._id) };
}

function listSortFor(status: AppointmentListQuery["status"]): Record<string, SortOrder> {
  if (status === "completed" || status === "cancelled") {
    return { date: -1, startTime: -1, createdAt: -1, _id: -1 };
  }
  return { date: 1, startTime: 1, createdAt: 1, _id: 1 };
}

/**
 * Patient appointment history.
 * - `upcoming` pseudo-status matches pending/confirmed/in-progress (ascending).
 * - `completed` / `cancelled` are newest-first.
 * - Active statuses and unfiltered queries are sorted chronologically.
 */
export async function listMyAppointments(
  patientId: string,
  query: AppointmentListQuery
) {
  const filter: FilterQuery<IAppointment> = { patientId: toObjectId(patientId) };
  if (query.status === "upcoming") {
    filter.status = { $in: ACTIVE_APPOINTMENT_STATUS_LIST };
  } else if (query.status) {
    filter.status = query.status;
  }

  const { docs, total } = await queryAppointmentList({
    filter,
    sort: listSortFor(query.status),
    skip: skipFor(query.page, query.limit),
    limit: query.limit,
  });

  return {
    appointments: await serializeAppointments(docs),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

/**
 * Appointment detail for the patient owner, the participating doctor or an
 * admin. Operators/admins additionally receive up to 5 earlier appointments of
 * the same patient (`patientHistory`) for clinical context.
 */
export async function getAppointmentDetail(
  appointmentId: string,
  user: AuthUserDocument
) {
  const populated = await findAppointmentPopulated(appointmentId);
  if (!populated) {
    throw ApiError.notFound("Appointment not found.");
  }

  const { doc, payment } = populated;
  const userId = String(user._id);
  const isOwner = idString(doc.patientId) === userId;
  const isDoctor = idString(doc.doctorId) === userId;
  const isAdmin = user.role === "admin";

  if (!isOwner && !isDoctor && !isAdmin) {
    throw ApiError.forbidden();
  }

  const response: LeanRecord = {
    appointment: serializeAppointment(doc, payment),
  };

  if (user.role === "operator" || user.role === "admin") {
    const patientObjectId = idString(doc.patientId);
    const history = await Appointment.find({
      patientId: patientObjectId,
      _id: { $ne: doc._id },
    })
      .sort({ date: -1, startTime: -1, createdAt: -1 })
      .limit(5)
      .populate(APPOINTMENT_DOCTOR_POPULATE)
      .populate(APPOINTMENT_PATIENT_POPULATE)
      .lean();
    response.patientHistory = history.map((item) =>
      serializeAppointment(item as unknown as LeanRecord, null)
    );
  }

  return response;
}

/**
 * Cancel a pending appointment (patient owner only).
 * - Rejects non-pending appointments with 409.
 * - Releases a future slot back to `open`.
 * - Marks any still-pending Payment attempt for the booking as `cancelled`.
 */
export async function cancelMyAppointment(
  appointmentId: string,
  patientId: string,
  input: CancelAppointmentInput
) {
  const existing = await Appointment.findById(appointmentId).lean();
  if (!existing) {
    throw ApiError.notFound("Appointment not found.");
  }
  if (String(existing.patientId) !== String(patientId)) {
    throw ApiError.forbidden();
  }
  if (existing.status !== "pending") {
    throw ApiError.conflict(CANCEL_NOT_ALLOWED_MESSAGE);
  }

  const reason = input.reason?.trim();

  const updated = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      patientId: toObjectId(patientId),
      status: "pending",
    },
    {
      $set: {
        status: "cancelled",
        cancelledByRole: "user",
        ...(reason ? { cancelReason: reason } : {}),
      },
    },
    { new: true }
  ).lean();

  if (!updated) {
    const stillExists = await Appointment.exists({ _id: appointmentId });
    if (!stillExists) throw ApiError.notFound("Appointment not found.");
    throw ApiError.conflict(CANCEL_NOT_ALLOWED_MESSAGE);
  }

  // Release future slot + void pending payment attempts.
  await releaseBookingResources(updated as unknown as LeanRecord);

  const populated = await findAppointmentPopulated(String(updated._id));
  return {
    appointment: serializeAppointment(
      (populated?.doc ?? (updated as unknown as LeanRecord)) as LeanRecord,
      populated?.payment ?? null
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* Operator consultation management                                           */
/* -------------------------------------------------------------------------- */

/**
 * Strict operator state machine:
 * - confirmed → in-progress (start consultation)
 * - confirmed → cancelled   (cancel before starting)
 * - in-progress → completed (finish consultation)
 * Every other transition is rejected with 409. Admins may only cancel a
 * non-terminal appointment through the same endpoint.
 */
const OPERATOR_TRANSITIONS: Partial<Record<AppointmentStatus, AppointmentStatus[]>> = {
  confirmed: ["in-progress", "cancelled"],
  "in-progress": ["completed"],
};

const ADMIN_CANCELLABLE_STATUSES: AppointmentStatus[] = [
  "pending",
  "confirmed",
  "in-progress",
];

const ATTENDANCE_ALLOWED_STATUSES: AppointmentStatus[] = [
  "confirmed",
  "in-progress",
  "completed",
];

const PRESCRIPTION_ALLOWED_STATUSES: AppointmentStatus[] = [
  "in-progress",
  "completed",
];

const ATTENDANCE_STATUS_MESSAGE =
  "Attendance can only be recorded for confirmed, in-progress or completed consultations.";
const PRESCRIPTION_STATUS_MESSAGE =
  "A prescription can only be issued while the consultation is in progress or completed.";

async function serializeAppointmentById(appointmentId: string) {
  const populated = await findAppointmentPopulated(appointmentId);
  if (!populated) {
    throw ApiError.notFound("Appointment not found.");
  }
  return serializeAppointment(populated.doc, populated.payment);
}

/** Operator patient queue, scoped to the authenticated doctor's own records. */
export async function listOperatorAppointments(
  doctorId: string,
  query: OperatorAppointmentsQuery
) {
  const filter: FilterQuery<IAppointment> = { doctorId: toObjectId(doctorId) };
  if (query.date) filter.date = query.date;
  if (query.status) filter.status = query.status;

  const { docs, total } = await queryAppointmentList({
    filter,
    sort: { date: -1, startTime: -1, createdAt: -1, _id: -1 },
    skip: skipFor(query.page, query.limit),
    limit: query.limit,
  });

  return {
    appointments: await serializeAppointments(docs),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

/**
 * Advance or cancel an appointment.
 * - Operators (own appointments only) follow OPERATOR_TRANSITIONS.
 * - Admins may cancel any appointment that is not already terminal.
 * Cancellations free the future slot and void pending payment attempts.
 */
export async function updateAppointmentStatus(
  appointmentId: string,
  user: AuthUserDocument,
  input: UpdateAppointmentStatusInput
) {
  const existing = await Appointment.findById(appointmentId).lean();
  if (!existing) {
    throw ApiError.notFound("Appointment not found.");
  }

  const isAdmin = user.role === "admin";
  const isOwnerDoctor =
    user.role === "operator" && String(existing.doctorId) === String(user._id);
  if (!isAdmin && !isOwnerDoctor) {
    throw ApiError.forbidden();
  }

  const cancelReason = (input.cancelReason ?? input.reason)?.trim();
  const targetStatus = input.status;

  if (isAdmin && !isOwnerDoctor) {
    if (targetStatus !== "cancelled") {
      throw ApiError.conflict(
        "Administrators can only cancel an appointment from this endpoint."
      );
    }
    if (!ADMIN_CANCELLABLE_STATUSES.includes(existing.status)) {
      throw ApiError.conflict(
        "Only active appointments can be cancelled by an administrator."
      );
    }

    const updated = await Appointment.findOneAndUpdate(
      { _id: appointmentId, status: { $in: ADMIN_CANCELLABLE_STATUSES } },
      {
        $set: {
          status: "cancelled",
          cancelledByRole: "admin",
          ...(cancelReason ? { cancelReason } : {}),
        },
      },
      { new: true }
    ).lean();

    if (!updated) {
      throw ApiError.conflict(
        "This appointment changed state in the meantime. Please refresh and try again."
      );
    }

    await releaseBookingResources(updated as unknown as LeanRecord);
    return { appointment: await serializeAppointmentById(String(updated._id)) };
  }

  const allowedNext = OPERATOR_TRANSITIONS[existing.status] ?? [];
  if (!allowedNext.includes(targetStatus)) {
    throw ApiError.conflict(
      `An appointment with status "${existing.status}" cannot be changed to "${targetStatus}".`
    );
  }

  const updateSet: {
    status: AppointmentStatus;
    cancelledByRole?: "operator";
    cancelReason?: string;
  } = { status: targetStatus };
  if (targetStatus === "cancelled") {
    updateSet.cancelledByRole = "operator";
    if (cancelReason) updateSet.cancelReason = cancelReason;
  }

  const updated = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      doctorId: toObjectId(String(user._id)),
      status: existing.status,
    },
    { $set: updateSet },
    { new: true }
  ).lean();

  if (!updated) {
    const still = await Appointment.findById(appointmentId).lean();
    if (!still) throw ApiError.notFound("Appointment not found.");
    if (String(still.doctorId) !== String(user._id)) {
      throw ApiError.forbidden();
    }
    throw ApiError.conflict(
      "This appointment changed state in the meantime. Please refresh and try again."
    );
  }

  if (targetStatus === "cancelled") {
    await releaseBookingResources(updated as unknown as LeanRecord);
  }

  return { appointment: await serializeAppointmentById(String(updated._id)) };
}

/** Mark a patient present/absent for the operator's own consultation. */
export async function updateAppointmentAttendance(
  appointmentId: string,
  doctorId: string,
  input: UpdateAttendanceInput
) {
  const existing = await Appointment.findById(appointmentId)
    .select("doctorId status")
    .lean();
  if (!existing) {
    throw ApiError.notFound("Appointment not found.");
  }
  if (String(existing.doctorId) !== String(doctorId)) {
    throw ApiError.forbidden();
  }
  if (!ATTENDANCE_ALLOWED_STATUSES.includes(existing.status)) {
    throw ApiError.conflict(ATTENDANCE_STATUS_MESSAGE);
  }

  const updated = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      doctorId: toObjectId(doctorId),
      status: { $in: ATTENDANCE_ALLOWED_STATUSES },
    },
    { $set: { attendance: input.attendance } },
    { new: true }
  ).lean();

  if (!updated) {
    const still = await Appointment.findById(appointmentId)
      .select("doctorId")
      .lean();
    if (!still) throw ApiError.notFound("Appointment not found.");
    if (String(still.doctorId) !== String(doctorId)) {
      throw ApiError.forbidden();
    }
    throw ApiError.conflict(ATTENDANCE_STATUS_MESSAGE);
  }

  return { appointment: await serializeAppointmentById(String(updated._id)) };
}

/** Issue or replace the prescription for an in-progress/completed consultation. */
export async function upsertAppointmentPrescription(
  appointmentId: string,
  doctorId: string,
  input: UpsertPrescriptionInput
) {
  const existing = await Appointment.findById(appointmentId)
    .select("doctorId status")
    .lean();
  if (!existing) {
    throw ApiError.notFound("Appointment not found.");
  }
  if (String(existing.doctorId) !== String(doctorId)) {
    throw ApiError.forbidden();
  }
  if (!PRESCRIPTION_ALLOWED_STATUSES.includes(existing.status)) {
    throw ApiError.conflict(PRESCRIPTION_STATUS_MESSAGE);
  }

  const advice = input.advice?.trim();
  const notes = input.notes?.trim();
  const prescription = {
    medications: input.medications.map((medication) => ({
      name: medication.name.trim(),
      dosage: medication.dosage.trim(),
      frequency: medication.frequency.trim(),
      duration: medication.duration.trim(),
    })),
    ...(advice ? { advice } : {}),
    ...(notes ? { notes } : {}),
  };

  const updated = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      doctorId: toObjectId(doctorId),
      status: { $in: PRESCRIPTION_ALLOWED_STATUSES },
    },
    { $set: { prescription } },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    const still = await Appointment.findById(appointmentId)
      .select("doctorId")
      .lean();
    if (!still) throw ApiError.notFound("Appointment not found.");
    if (String(still.doctorId) !== String(doctorId)) {
      throw ApiError.forbidden();
    }
    throw ApiError.conflict(PRESCRIPTION_STATUS_MESSAGE);
  }

  return { appointment: await serializeAppointmentById(String(updated._id)) };
}
