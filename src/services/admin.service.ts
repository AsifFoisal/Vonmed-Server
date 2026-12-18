import type { FilterQuery } from "mongoose";
import {
  Appointment,
  ContactTicket,
  Payment,
  User,
  createDefaultDoctorProfile,
  type IAppointment,
  type IContactTicket,
  type IPayment,
  type IUser,
} from "../models";
import { ApiError } from "../utils/ApiError";
import { dhakaDayEnd, dhakaDayStart } from "../utils/dates";
import { escapeRegex } from "../utils/ids";
import { buildPaginationMeta, skipFor } from "../utils/pagination";
import type {
  AdminAppointmentsQuery,
  AdminBadgeInput,
  AdminContactTicketUpdateInput,
  AdminContactTicketsQuery,
  AdminDoctorsQuery,
  AdminRoleInput,
  AdminSuspendInput,
  AdminTransactionsQuery,
  AdminUsersQuery,
  AdminVerifyDoctorInput,
} from "../validators/admin.validator";
import {
  queryAppointmentList,
  serializeAppointments,
} from "./appointment.shared";
import { DOCTOR_DEPARTMENT_POPULATE } from "./doctor.service";
import {
  serializeAdminDoctor,
  serializeAdminUser,
  serializeContactTicket,
  serializePayment,
} from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanRecord = Record<string, any>;

/* -------------------------------------------------------------------------- */
/* Doctor verification                                                        */
/* -------------------------------------------------------------------------- */

/** Admin verification queue: operator accounts filtered by verification status. */
export async function listAdminDoctors(query: AdminDoctorsQuery) {
  const filter: FilterQuery<IUser> = {
    role: "operator",
    "doctorProfile.verificationStatus": query.status,
  };

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { name: regex },
      { email: regex },
      { phone: regex },
      { "doctorProfile.clinicName": regex },
      { "doctorProfile.licenseNumber": regex },
    ];
  }

  const [docs, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query.page, query.limit))
      .limit(query.limit)
      .populate(DOCTOR_DEPARTMENT_POPULATE)
      .lean(),
    User.countDocuments(filter),
  ]);

  return {
    doctors: docs.map((doc) =>
      serializeAdminDoctor(doc as unknown as LeanRecord)
    ),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

/**
 * Approve or reject a doctor's credential application.
 * Rejection always clears the verified badge and requires feedback (validated
 * at the request layer). Approval clears any previous rejection feedback.
 */
export async function verifyAdminDoctor(
  doctorId: string,
  input: AdminVerifyDoctorInput
) {
  const existing = await User.findOne({ _id: doctorId, role: "operator" })
    .select("_id")
    .lean();
  if (!existing) {
    throw ApiError.notFound("Doctor not found.");
  }

  const update: Record<string, unknown> = {
    "doctorProfile.verificationStatus": input.status,
  };
  if (input.status === "approved") {
    update["doctorProfile.verificationFeedback"] = "";
  } else {
    update["doctorProfile.verificationFeedback"] = input.feedback?.trim() ?? "";
    update["doctorProfile.verifiedBadge"] = false;
  }

  const doctor = await User.findOneAndUpdate(
    { _id: doctorId, role: "operator" },
    { $set: update },
    { new: true, runValidators: true }
  )
    .populate(DOCTOR_DEPARTMENT_POPULATE)
    .lean();

  if (!doctor) {
    throw ApiError.notFound("Doctor not found.");
  }

  return { doctor: serializeAdminDoctor(doctor as unknown as LeanRecord) };
}

/** Toggle the verified badge; only approved doctors are eligible. */
export async function setAdminDoctorBadge(
  doctorId: string,
  input: AdminBadgeInput
) {
  const existing = await User.findOne({ _id: doctorId, role: "operator" })
    .select("_id doctorProfile.verificationStatus")
    .lean();
  if (!existing) {
    throw ApiError.notFound("Doctor not found.");
  }
  if (existing.doctorProfile?.verificationStatus !== "approved") {
    throw ApiError.conflict(
      "Only approved doctors can be given or removed from the verified badge list."
    );
  }

  const doctor = await User.findOneAndUpdate(
    {
      _id: doctorId,
      role: "operator",
      "doctorProfile.verificationStatus": "approved",
    },
    { $set: { "doctorProfile.verifiedBadge": input.verifiedBadge } },
    { new: true }
  )
    .populate(DOCTOR_DEPARTMENT_POPULATE)
    .lean();

  if (!doctor) {
    throw ApiError.conflict(
      "Only approved doctors can be given or removed from the verified badge list."
    );
  }

  return { doctor: serializeAdminDoctor(doctor as unknown as LeanRecord) };
}

/* -------------------------------------------------------------------------- */
/* Users                                                                      */
/* -------------------------------------------------------------------------- */

/** Platform user directory with optional role/search filters (safe fields only). */
export async function listAdminUsers(query: AdminUsersQuery) {
  const filter: FilterQuery<IUser> = {};
  if (query.role) filter.role = query.role;
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { name: regex },
      { email: regex },
      { phone: regex },
      { location: regex },
    ];
  }

  const [docs, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query.page, query.limit))
      .limit(query.limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return {
    users: docs.map((doc) => serializeAdminUser(doc as unknown as LeanRecord)),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

/** Suspend or reactivate a non-admin account. Admins and self are protected. */
export async function suspendAdminUser(
  targetUserId: string,
  input: AdminSuspendInput,
  actingAdminId: string
) {
  const target = await User.findById(targetUserId)
    .select("_id role")
    .lean();
  if (!target) {
    throw ApiError.notFound("User not found.");
  }
  if (String(target._id) === String(actingAdminId)) {
    throw ApiError.forbidden("You cannot suspend your own account.");
  }
  if (target.role === "admin") {
    throw ApiError.forbidden("Admin accounts cannot be suspended.");
  }

  const updated = await User.findByIdAndUpdate(
    targetUserId,
    { $set: { isSuspended: input.isSuspended } },
    { new: true }
  ).lean();
  if (!updated) {
    throw ApiError.notFound("User not found.");
  }

  return { user: serializeAdminUser(updated as unknown as LeanRecord) };
}

/**
 * Change a user's role.
 * - Admins cannot change their own role (403).
 * - The last remaining admin cannot be demoted (409).
 * - Promoting to operator initializes `doctorProfile.verificationStatus` as
 *   `pending` (full default profile when none exists).
 * - Demoting an operator keeps the doctorProfile document but filters/scoping
 *   by role hides it from public/operator views.
 */
export async function changeAdminUserRole(
  targetUserId: string,
  input: AdminRoleInput,
  actingAdminId: string
) {
  const target = await User.findById(targetUserId)
    .select("_id role doctorProfile")
    .lean();
  if (!target) {
    throw ApiError.notFound("User not found.");
  }
  if (String(target._id) === String(actingAdminId)) {
    throw ApiError.forbidden("You cannot change your own role.");
  }

  if (target.role === "admin" && input.role !== "admin") {
    const adminCount = await User.countDocuments({ role: "admin" });
    if (adminCount <= 1) {
      throw ApiError.conflict("At least one admin account must remain.");
    }
  }

  const update: Record<string, unknown> = { role: input.role };
  if (input.role === "operator" && target.role !== "operator") {
    if (!target.doctorProfile) {
      update.doctorProfile = createDefaultDoctorProfile();
    } else {
      update["doctorProfile.verificationStatus"] = "pending";
    }
  }

  const updated = await User.findByIdAndUpdate(
    targetUserId,
    { $set: update },
    { new: true, runValidators: true }
  ).lean();
  if (!updated) {
    throw ApiError.notFound("User not found.");
  }

  return { user: serializeAdminUser(updated as unknown as LeanRecord) };
}

/* -------------------------------------------------------------------------- */
/* Transactions & appointments                                                */
/* -------------------------------------------------------------------------- */

/** Transaction ledger with filters, populated parties and aggregated totals. */
export async function listAdminTransactions(query: AdminTransactionsQuery) {
  const match: Record<string, unknown> = {};

  if (query.status) match.status = query.status;

  if (query.from || query.to) {
    const createdAt: Record<string, Date> = {};
    if (query.from) createdAt.$gte = dhakaDayStart(query.from);
    if (query.to) createdAt.$lte = dhakaDayEnd(query.to);
    match.createdAt = createdAt;
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    const matchedUsers = await User.find({
      $or: [{ name: regex }, { email: regex }],
    })
      .select("_id")
      .limit(200)
      .lean();
    const userIds = matchedUsers.map((user) => user._id);
    match.$or = [
      { transactionId: regex },
      { bookingRef: regex },
      ...(userIds.length > 0
        ? [{ patientId: { $in: userIds } }, { doctorId: { $in: userIds } }]
        : []),
    ];
  }

  const [summaryRows, docs, total] = await Promise.all([
    Payment.aggregate<{ totalAmount?: number; paidAmount?: number }>([
      { $match: match },
      {
        $group: {
          _id: null,
          totalAmount: { $sum: "$amount" },
          paidAmount: {
            $sum: {
              $cond: [{ $eq: ["$status", "paid"] }, "$amount", 0],
            },
          },
        },
      },
      { $project: { _id: 0, totalAmount: 1, paidAmount: 1 } },
    ]),
    Payment.find(match as FilterQuery<IPayment>)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query.page, query.limit))
      .limit(query.limit)
      .populate({
        path: "appointmentId",
        select: "date startTime endTime mode fee status paymentStatus doctorId patientId",
        populate: { path: "doctorId", select: "name" },
      })
      .populate({ path: "patientId", select: "name email image phone" })
      .populate({ path: "doctorId", select: "name email image" })
      .lean(),
    Payment.countDocuments(match as FilterQuery<IPayment>),
  ]);

  const summaryRow = summaryRows[0] ?? {};
  const summary = {
    totalAmount: Number.isFinite(Number(summaryRow.totalAmount))
      ? Math.round(Number(summaryRow.totalAmount))
      : 0,
    paidAmount: Number.isFinite(Number(summaryRow.paidAmount))
      ? Math.round(Number(summaryRow.paidAmount))
      : 0,
  };

  return {
    payments: docs.map((doc) =>
      serializePayment(doc as unknown as LeanRecord)
    ),
    meta: buildPaginationMeta(query.page, query.limit, total),
    summary,
  };
}

/** Every appointment on the platform with optional status/date filters. */
export async function listAdminAppointments(query: AdminAppointmentsQuery) {
  const filter: FilterQuery<IAppointment> = {};
  if (query.status) filter.status = query.status;
  if (query.date) filter.date = query.date;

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

/* -------------------------------------------------------------------------- */
/* Contact tickets                                                            */
/* -------------------------------------------------------------------------- */

export async function listAdminContactTickets(
  query: AdminContactTicketsQuery
) {
  const filter: FilterQuery<IContactTicket> = {};
  if (query.status) filter.status = query.status;

  const tickets = await ContactTicket.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  return {
    tickets: tickets.map((ticket) =>
      serializeContactTicket(ticket as unknown as LeanRecord)
    ),
  };
}

export async function updateAdminContactTicket(
  ticketId: string,
  input: AdminContactTicketUpdateInput
) {
  const ticket = await ContactTicket.findByIdAndUpdate(
    ticketId,
    { $set: { status: input.status } },
    { new: true, runValidators: true }
  ).lean();

  if (!ticket) {
    throw ApiError.notFound("Contact ticket not found.");
  }

  return {
    ticket: serializeContactTicket(ticket as unknown as LeanRecord),
  };
}
