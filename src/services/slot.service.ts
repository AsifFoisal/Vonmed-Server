import type { FilterQuery } from "mongoose";
import {
  ACTIVE_APPOINTMENT_STATUS_LIST,
  Appointment,
  Slot,
  type ISlot,
} from "../models";
import { isDuplicateKeyError } from "../middlewares/sanitize";
import { MESSAGES } from "../types/domain";
import { ApiError } from "../utils/ApiError";
import { todayDhaka } from "../utils/dates";
import { isValidObjectId, toObjectId } from "../utils/ids";
import type {
  CreateSlotInput,
  UpdateSlotInput,
} from "../validators/slot.validator";
import { serializeSlot } from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanSlot = Record<string, any>;

type SlotTimingErrors = Array<{ path: string; message: string }>;

/** Validates merged slot timing rules; throws a 400 with field errors. */
function assertSlotTiming(date: string, startTime: string, endTime: string): void {
  const errors: SlotTimingErrors = [];
  if (date < todayDhaka()) {
    errors.push({ path: "date", message: "Date cannot be in the past." });
  }
  if (endTime <= startTime) {
    errors.push({
      path: "endTime",
      message: "End time must be after start time.",
    });
  }
  if (errors.length > 0) {
    throw new ApiError(400, errors[0]!.message, errors);
  }
}

/**
 * Throws 409 when the doctor already owns a non-closed slot on the same day
 * whose interval overlaps `[startTime, endTime)`.
 */
async function assertNoOverlap(
  doctorId: string,
  date: string,
  startTime: string,
  endTime: string,
  excludeSlotId?: string
): Promise<void> {
  const filter: FilterQuery<ISlot> = {
    doctorId,
    date,
    status: { $ne: "closed" },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  };
  if (excludeSlotId) {
    filter._id = { $ne: excludeSlotId };
  }
  const overlap = await Slot.exists(filter);
  if (overlap) {
    throw ApiError.conflict(MESSAGES.SLOT_OVERLAP);
  }
}

function slotIdOf(slot: { _id: unknown }): string {
  return String(slot._id);
}

/**
 * Create an open consultation slot for the authenticated operator.
 * Identity (doctorId) always comes from the verified JWT user — never the body.
 */
export async function createSlot(doctorId: string, input: CreateSlotInput) {
  assertSlotTiming(input.date, input.startTime, input.endTime);
  await assertNoOverlap(doctorId, input.date, input.startTime, input.endTime);

  let slot;
  try {
    slot = await Slot.create({
      doctorId: toObjectId(doctorId),
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      fee: input.fee,
      mode: input.mode,
      status: "open",
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict(MESSAGES.SLOT_OVERLAP);
    }
    throw error;
  }

  return serializeSlot(slot as unknown as LeanSlot);
}

/** List all of the operator's slots (every status) in a date range. */
export async function listMySlots(doctorId: string, from?: string, to?: string) {
  const filter: FilterQuery<ISlot> = { doctorId: toObjectId(doctorId) };
  if (from || to) {
    filter.date = {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    };
  }
  const slots = await Slot.find(filter).sort({ date: 1, startTime: 1 }).lean();
  return slots.map((slot) => serializeSlot(slot as unknown as LeanSlot));
}

/**
 * Update an open slot owned by the operator. Timing and overlap rules are
 * re-validated against the merged values, excluding the slot itself.
 */
export async function updateSlot(
  slotId: string,
  doctorId: string,
  input: UpdateSlotInput
) {
  if (!isValidObjectId(slotId)) {
    throw ApiError.notFound("Slot not found.");
  }

  const existing = await Slot.findById(slotId).lean();
  if (!existing) {
    throw ApiError.notFound("Slot not found.");
  }
  if (String(existing.doctorId) !== String(doctorId)) {
    throw ApiError.forbidden();
  }
  if (existing.status !== "open") {
    throw ApiError.conflict("Only open slots can be modified.");
  }

  const nextDate = input.date ?? existing.date;
  const nextStart = input.startTime ?? existing.startTime;
  const nextEnd = input.endTime ?? existing.endTime;
  assertSlotTiming(nextDate, nextStart, nextEnd);

  await assertNoOverlap(doctorId, nextDate, nextStart, nextEnd, slotId);

  const changes: Record<string, unknown> = {};
  if (input.date !== undefined) changes.date = input.date;
  if (input.startTime !== undefined) changes.startTime = input.startTime;
  if (input.endTime !== undefined) changes.endTime = input.endTime;
  if (input.fee !== undefined) changes.fee = input.fee;
  if (input.mode !== undefined) changes.mode = input.mode;

  let updated;
  try {
    // Conditional on `status: "open"` so a concurrent booking cannot be edited.
    updated = await Slot.findOneAndUpdate(
      { _id: slotId, doctorId: toObjectId(doctorId), status: "open" },
      { $set: changes },
      { new: true, runValidators: true }
    ).lean();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict(MESSAGES.SLOT_OVERLAP);
    }
    throw error;
  }

  if (!updated) {
    const stillThere = await Slot.exists({ _id: slotId });
    if (!stillThere) throw ApiError.notFound("Slot not found.");
    throw ApiError.conflict("Only open slots can be modified.");
  }

  return serializeSlot(updated as unknown as LeanSlot);
}

/**
 * Delete an operator-owned slot unless an active appointment (pending,
 * confirmed or in-progress) still references it.
 */
export async function deleteSlot(slotId: string, doctorId: string) {
  if (!isValidObjectId(slotId)) {
    throw ApiError.notFound("Slot not found.");
  }

  const slot = await Slot.findById(slotId).lean();
  if (!slot) {
    throw ApiError.notFound("Slot not found.");
  }
  if (String(slot.doctorId) !== String(doctorId)) {
    throw ApiError.forbidden();
  }

  const hasActiveAppointment = await Appointment.exists({
    slotId: slot._id,
    status: { $in: ACTIVE_APPOINTMENT_STATUS_LIST },
  });
  if (hasActiveAppointment) {
    throw ApiError.conflict(
      "This slot has an active appointment and cannot be deleted."
    );
  }

  const deleted = await Slot.findOneAndDelete({
    _id: slot._id,
    doctorId: toObjectId(doctorId),
  }).lean();

  if (!deleted) {
    throw ApiError.notFound("Slot not found.");
  }

  return serializeSlot(deleted as unknown as LeanSlot);
}

export { slotIdOf };
