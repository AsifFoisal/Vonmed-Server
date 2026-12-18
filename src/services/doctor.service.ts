import type { FilterQuery, SortOrder } from "mongoose";
import { Department, Review, Slot, User, type IUser } from "../models";
import { ApiError } from "../utils/ApiError";
import {
  addDaysISO,
  dhakaNow,
  nowTimeDhaka,
  todayDhaka,
} from "../utils/dates";
import { escapeRegex } from "../utils/ids";
import { buildPaginationMeta, skipFor } from "../utils/pagination";
import type { DoctorListQuery } from "../validators/doctor.validator";
import {
  serializeDoctorCard,
  serializeDoctorDetail,
  serializeReview,
  serializeSlot,
} from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanDoctor = Record<string, any>;

/** Base match for publicly visible doctors: approved, active operators. */
export const PUBLIC_DOCTOR_MATCH: FilterQuery<IUser> = {
  role: "operator",
  isSuspended: false,
  "doctorProfile.verificationStatus": "approved",
};

/** Populate path so serializers can emit `department: {_id,name,slug}`. */
export const DOCTOR_DEPARTMENT_POPULATE = {
  path: "doctorProfile.department",
  select: "name slug",
};

const RATING_SORT: Record<string, SortOrder> = {
  "doctorProfile.ratingAvg": -1,
  "doctorProfile.ratingCount": -1,
  _id: 1,
};

const DOCTOR_SORTS: Record<string, Record<string, SortOrder>> = {
  rating: RATING_SORT,
  fee_asc: { "doctorProfile.fee": 1, _id: 1 },
  fee_desc: { "doctorProfile.fee": -1, _id: 1 },
  experience: { "doctorProfile.experienceYears": -1, _id: 1 },
};

/**
 * Public doctor directory with compound `$and` filtering and whitelisted
 * sorting (Challenge 4).
 */
export async function listDoctors(query: DoctorListQuery) {
  const and: FilterQuery<IUser>[] = [];

  if (query.department) {
    const department = await Department.findOne({ slug: query.department })
      .select("_id")
      .lean();
    if (!department) {
      // Unknown department slug: valid query, simply no matches.
      return {
        doctors: [],
        meta: buildPaginationMeta(query.page, query.limit, 0),
      };
    }
    and.push({ "doctorProfile.department": department._id });
  }

  if (query.location) {
    const regex = new RegExp(escapeRegex(query.location), "i");
    and.push({
      $or: [{ location: regex }, { "doctorProfile.clinicName": regex }],
    });
  }

  const feeFilter: Record<string, number> = {};
  if (query.minFee !== undefined) feeFilter.$gte = query.minFee;
  if (query.maxFee !== undefined) feeFilter.$lte = query.maxFee;
  if (Object.keys(feeFilter).length > 0) {
    and.push({ "doctorProfile.fee": feeFilter });
  }

  if (query.verified === true) {
    and.push({ "doctorProfile.verifiedBadge": true });
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    const matchingDepartments = await Department.find({ name: regex })
      .distinct("_id");
    const searchOr: FilterQuery<IUser>[] = [
      { name: regex },
      { "doctorProfile.clinicName": regex },
      { "doctorProfile.conditionsTreated": regex },
    ];
    if (matchingDepartments.length > 0) {
      searchOr.push({ "doctorProfile.department": { $in: matchingDepartments } });
    }
    and.push({ $or: searchOr });
  }

  const filter: FilterQuery<IUser> = {
    ...PUBLIC_DOCTOR_MATCH,
    ...(and.length > 0 ? { $and: and } : {}),
  };

  const sort = DOCTOR_SORTS[query.sort ?? "rating"] ?? RATING_SORT;
  const skip = skipFor(query.page, query.limit);

  const [docs, total] = await Promise.all([
    User.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(query.limit)
      .populate(DOCTOR_DEPARTMENT_POPULATE)
      .lean(),
    User.countDocuments(filter),
  ]);

  return {
    doctors: docs.map((doc) => serializeDoctorCard(doc as unknown as LeanDoctor)),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

/** Featured (verified-badge) doctors for the home page. */
export async function listFeaturedDoctors(limit: number) {
  const docs = await User.find({
    ...PUBLIC_DOCTOR_MATCH,
    "doctorProfile.verifiedBadge": true,
  })
    .sort(RATING_SORT)
    .limit(limit)
    .populate(DOCTOR_DEPARTMENT_POPULATE)
    .lean();

  return docs.map((doc) => serializeDoctorCard(doc as unknown as LeanDoctor));
}

/** Approved doctor detail + latest 5 reviews. Hidden doctors return 404. */
export async function getDoctorDetail(doctorId: string) {
  const doctor = await User.findOne({ _id: doctorId, ...PUBLIC_DOCTOR_MATCH })
    .populate(DOCTOR_DEPARTMENT_POPULATE)
    .lean();

  if (!doctor) {
    throw ApiError.notFound("Doctor not found.");
  }

  const reviews = await Review.find({ doctorId: doctor._id })
    .sort({ createdAt: -1, _id: -1 })
    .limit(5)
    .populate({ path: "patientId", select: "name image" })
    .lean();

  return {
    doctor: serializeDoctorDetail(doctor as unknown as LeanDoctor),
    reviews: reviews.map((review) => serializeReview(review as unknown as LeanDoctor)),
  };
}

/**
 * Open, not-yet-started slots for a visible doctor.
 * - With `date`: only that day's open slots in the future (Asia/Dhaka).
 * - Without `date`: upcoming open slots across the next 14 days (today+13).
 */
export async function getDoctorSlots(doctorId: string, date?: string) {
  const doctor = await User.exists({ _id: doctorId, ...PUBLIC_DOCTOR_MATCH });
  if (!doctor) {
    throw ApiError.notFound("Doctor not found.");
  }

  const now = new Date();
  const today = dhakaNow(now).date;

  if (date) {
    if (date < today) return [];
    const filter: Record<string, unknown> = {
      doctorId,
      date,
      status: "open",
    };
    if (date === today) {
      filter.startTime = { $gt: nowTimeDhaka(now) };
    }
    const slots = await Slot.find(filter).sort({ startTime: 1 }).lean();
    return slots.map((slot) => serializeSlot(slot as unknown as LeanDoctor));
  }

  const lastDay = addDaysISO(today, 13);
  const slots = await Slot.find({
    doctorId,
    status: "open",
    $or: [
      { date: { $gt: today, $lte: lastDay } },
      { date: today, startTime: { $gt: nowTimeDhaka(now) } },
    ],
  })
    .sort({ date: 1, startTime: 1 })
    .lean();

  return slots.map((slot) => serializeSlot(slot as unknown as LeanDoctor));
}

/** Today's Dhaka date helper re-exported for tests. */
export { todayDhaka };
