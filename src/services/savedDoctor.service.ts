import { SavedDoctor, User } from "../models";
import { isDuplicateKeyError } from "../middlewares/sanitize";
import { ApiError } from "../utils/ApiError";
import { toObjectId } from "../utils/ids";
import type { SavedDoctorInput } from "../validators/payment.validator";
import {
  DOCTOR_DEPARTMENT_POPULATE,
  PUBLIC_DOCTOR_MATCH,
} from "./doctor.service";
import { serializeDoctorCard } from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanRecord = Record<string, any>;

const ALREADY_SAVED_MESSAGE = "This doctor is already in your saved list.";

/**
 * List the caller's saved doctors as populated, publicly visible DoctorCards,
 * preserving most-recently-saved order. Saved entries whose doctor is no
 * longer approved/active are omitted.
 */
export async function listSavedDoctors(userId: string) {
  const rows = await SavedDoctor.find({ patientId: toObjectId(userId) })
    .sort({ createdAt: -1, _id: -1 })
    .select("doctorId")
    .lean();

  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.doctorId);
  const doctors = await User.find({
    _id: { $in: ids },
    ...PUBLIC_DOCTOR_MATCH,
  })
    .populate(DOCTOR_DEPARTMENT_POPULATE)
    .lean();

  const byId = new Map<string, LeanRecord>();
  for (const doctor of doctors) {
    byId.set(String(doctor._id), doctor as unknown as LeanRecord);
  }

  return ids
    .map((id) => byId.get(String(id)))
    .filter((doctor): doctor is LeanRecord => Boolean(doctor))
    .map((doctor) => serializeDoctorCard(doctor));
}

/** Save a visible, approved doctor. Duplicate saves return 409. */
export async function addSavedDoctor(userId: string, input: SavedDoctorInput) {
  const doctor = await User.findOne({
    _id: input.doctorId,
    ...PUBLIC_DOCTOR_MATCH,
  }).lean();
  if (!doctor) {
    // Per the API contract a doctor that is not a visible, approved specialist
    // is treated as an invalid save target (409 conflict, not 404).
    throw ApiError.conflict("This doctor is not available to save.");
  }

  const existing = await SavedDoctor.exists({
    patientId: toObjectId(userId),
    doctorId: input.doctorId,
  });
  if (existing) {
    throw ApiError.conflict(ALREADY_SAVED_MESSAGE);
  }

  try {
    await SavedDoctor.create({
      patientId: toObjectId(userId),
      doctorId: toObjectId(input.doctorId),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict(ALREADY_SAVED_MESSAGE);
    }
    throw error;
  }

  const populated = await User.findById(input.doctorId)
    .populate(DOCTOR_DEPARTMENT_POPULATE)
    .lean();

  return { doctor: serializeDoctorCard(populated as unknown as LeanRecord) };
}

/** Remove a doctor from the caller's saved list. */
export async function removeSavedDoctor(userId: string, doctorId: string) {
  const deleted = await SavedDoctor.findOneAndDelete({
    patientId: toObjectId(userId),
    doctorId: toObjectId(doctorId),
  }).lean();

  if (!deleted) {
    throw ApiError.notFound("This doctor is not in your saved list.");
  }

  return { doctorId: String(doctorId) };
}
