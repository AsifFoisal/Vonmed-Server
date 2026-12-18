import type { Types } from "mongoose";
import { Appointment, Review, User } from "../models";
import { isDuplicateKeyError } from "../middlewares/sanitize";
import { MESSAGES } from "../types/domain";
import { ApiError } from "../utils/ApiError";
import { toObjectId } from "../utils/ids";
import type { ReviewInput } from "../validators/payment.validator";
import { serializeReview } from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanRecord = Record<string, any>;

interface RatingAggregateRow {
  _id: Types.ObjectId;
  ratingAvg: number;
  ratingCount: number;
}

/**
 * Create a review for a completed consultation owned by the patient and
 * recompute the doctor's persisted `ratingAvg` / `ratingCount` from the
 * Review collection using an aggregation pipeline.
 */
export async function createReview(patientId: string, input: ReviewInput) {
  const appointment = await Appointment.findById(input.appointmentId).lean();
  if (!appointment) {
    throw ApiError.notFound("Appointment not found.");
  }
  if (String(appointment.patientId) !== String(patientId)) {
    throw ApiError.forbidden();
  }
  if (appointment.status !== "completed") {
    throw ApiError.conflict("You can only review a completed consultation.");
  }

  const alreadyReviewed = await Review.exists({ appointmentId: appointment._id });
  if (alreadyReviewed) {
    throw ApiError.conflict(MESSAGES.DUPLICATE_REVIEW);
  }

  let review;
  try {
    review = await Review.create({
      appointmentId: appointment._id,
      doctorId: appointment.doctorId,
      patientId: toObjectId(patientId),
      rating: input.rating,
      comment: input.comment,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict(MESSAGES.DUPLICATE_REVIEW);
    }
    throw error;
  }

  const [aggregate] = await Review.aggregate<RatingAggregateRow>([
    { $match: { doctorId: appointment.doctorId } },
    {
      $group: {
        _id: "$doctorId",
        ratingAvg: { $avg: "$rating" },
        ratingCount: { $sum: 1 },
      },
    },
  ]);

  const ratingCount = Number(aggregate?.ratingCount) || 0;
  const ratingAvg =
    ratingCount > 0 && aggregate
      ? Math.round(Number(aggregate.ratingAvg) * 100) / 100
      : 0;

  await User.updateOne(
    { _id: appointment.doctorId },
    {
      $set: {
        "doctorProfile.ratingAvg": ratingAvg,
        "doctorProfile.ratingCount": ratingCount,
      },
    }
  );

  const populated = await Review.findById(review._id)
    .populate({ path: "patientId", select: "name image" })
    .lean();

  return {
    review: serializeReview(populated as unknown as LeanRecord),
    doctor: { _id: String(appointment.doctorId), ratingAvg, ratingCount },
  };
}
