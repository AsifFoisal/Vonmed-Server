import type { ClientSession, FilterQuery, SortOrder } from "mongoose";
import { runInTransaction } from "../config/db";
import {
  ACTIVE_APPOINTMENT_STATUS_LIST,
  Appointment,
  Payment,
  Slot,
  type IAppointment,
} from "../models";
import { MESSAGES } from "../types/domain";
import { ApiError } from "../utils/ApiError";
import type { AuthUserDocument } from "../utils/authUser";
import { isFutureDhakaDateTime } from "../utils/dates";
import { toObjectId } from "../utils/ids";
import { buildPaginationMeta, skipFor } from "../utils/pagination";
import type {
  AppointmentListQuery,
  CancelAppointmentInput,
  CreateAppointmentInput,
} from "../validators/appointment.validator";
import {
  findAppointmentPopulated,
  idString,
  queryAppointmentList,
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

  // Release the reserved slot only when the consultation is still upcoming.
  if (isFutureDhakaDateTime(updated.date, updated.startTime)) {
    await Slot.updateOne(
      { _id: updated.slotId, status: "booked" },
      { $set: { status: "open" } }
    );
  }

  // Unpaid booking attempts are voided; paid/refunded records are untouched.
  await Payment.updateMany(
    { appointmentId: updated._id, status: "pending" },
    { $set: { status: "cancelled" } }
  );

  const populated = await findAppointmentPopulated(String(updated._id));
  return {
    appointment: serializeAppointment(
      (populated?.doc ?? (updated as unknown as LeanRecord)) as LeanRecord,
      populated?.payment ?? null
    ),
  };
}
