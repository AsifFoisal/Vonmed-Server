import type { ClientSession, Types } from "mongoose";
import { env } from "../config/env";
import { runInTransaction } from "../config/db";
import { Appointment, Payment } from "../models";
import { isDuplicateKeyError } from "../middlewares/sanitize";
import { ApiError } from "../utils/ApiError";
import { todayDhaka } from "../utils/dates";
import {
  generateBookingRef,
  generateTransactionId,
  toObjectId,
} from "../utils/ids";
import type { InitPaymentInput } from "../validators/payment.validator";
import {
  createSslcommerzSession,
  validateSslcommerzTransaction,
} from "./sslcommerz.service";
import { serializePayment } from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanRecord = Record<string, any>;

const GATEWAY_UNAVAILABLE_MESSAGE =
  "We could not connect to the payment gateway right now. Please try again in a moment.";

/** Whitelisted, non-sensitive subset of SSLCommerz validation fields. */
const GATEWAY_RESPONSE_FIELDS = [
  "status",
  "tran_id",
  "val_id",
  "amount",
  "currency",
  "store_amount",
  "bank_tran_id",
  "card_type",
  "card_brand",
  "card_issuer",
  "card_country",
  "currency_amount",
  "currency_rate",
  "base_finance",
  "tran_date",
  "risk_level",
  "risk_title",
] as const;

function cleanGatewayResponse(raw: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const field of GATEWAY_RESPONSE_FIELDS) {
    const value = raw[field];
    if (value === undefined || value === null) continue;
    if (typeof value === "string") {
      clean[field] = value.slice(0, 200);
    } else if (typeof value === "number" || typeof value === "boolean") {
      clean[field] = value;
    }
  }
  return clean;
}

function buildFrontendUrl(path: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  const queryString = params.toString();
  return `${env.primaryFrontendUrl}${path}${queryString ? `?${queryString}` : ""}`;
}

/** Patient payment history, newest first, with appointment + doctor summary. */
export async function listMyPayments(patientId: string) {
  const payments = await Payment.find({ patientId: toObjectId(patientId) })
    .sort({ createdAt: -1, _id: -1 })
    .populate({
      path: "appointmentId",
      select: "date startTime mode doctorId",
      populate: { path: "doctorId", select: "name" },
    })
    .lean();

  return payments.map((payment) =>
    serializePayment(payment as unknown as LeanRecord)
  );
}

/** Create a fresh pending Payment with collision-safe unique references. */
async function createPendingPayment(
  appointmentId: Types.ObjectId,
  patientId: Types.ObjectId,
  doctorId: Types.ObjectId,
  amount: number
) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    // Nudge the clock slightly on retries so timestamp-based tran IDs differ.
    const now = new Date(
      Date.now() + attempt * 1_000 + Math.floor(Math.random() * 1_000)
    );
    try {
      return await Payment.create({
        appointmentId,
        patientId,
        doctorId,
        amount,
        currency: "BDT",
        provider: "sslcommerz",
        transactionId: generateTransactionId(String(appointmentId), now),
        bookingRef: generateBookingRef(now),
        status: "pending",
      });
    } catch (error) {
      if (isDuplicateKeyError(error) && attempt < 5) continue;
      if (isDuplicateKeyError(error)) {
        throw new ApiError(
          503,
          "We could not generate a unique payment reference. Please try again."
        );
      }
      throw error;
    }
  }
  throw new ApiError(503, "We could not generate a unique payment reference. Please try again.");
}

/**
 * Initialise an SSLCommerz hosted-checkout payment for a pending, unpaid
 * appointment owned by the caller.
 *
 * The amount is always taken from the appointment (`fee`) and the requested
 * payment record — never from the client. An existing pending Payment record
 * is reused (refreshed) so repeated clicks do not create duplicate bookings;
 * a gateway failure marks that attempt failed and the next call starts fresh.
 */
export async function initPayment(patientId: string, input: InitPaymentInput) {
  if (!env.SSLCZ_CONFIGURED) {
    throw new ApiError(
      503,
      "Online payments are unavailable until SSLCommerz credentials are configured."
    );
  }

  const appointment = await Appointment.findById(input.appointmentId)
    .populate({ path: "patientId", select: "name email phone location" })
    .lean();

  if (!appointment) {
    throw ApiError.notFound("Appointment not found.");
  }
  const ownerId = String(
    (appointment.patientId as unknown as { _id?: unknown })?._id ??
      appointment.patientId
  );
  if (ownerId !== String(patientId)) {
    throw ApiError.forbidden();
  }
  if (appointment.status !== "pending" || appointment.paymentStatus !== "unpaid") {
    throw ApiError.conflict("This appointment is not awaiting payment.");
  }
  if (appointment.date < todayDhaka()) {
    throw ApiError.conflict(
      "The appointment date has passed and can no longer be paid online."
    );
  }
  const fee = Number(appointment.fee);
  if (!Number.isFinite(fee) || fee <= 0) {
    throw ApiError.badRequest(
      "This appointment does not have a valid consultation fee."
    );
  }

  const alreadyPaid = await Payment.exists({
    appointmentId: appointment._id,
    status: "paid",
  });
  if (alreadyPaid) {
    throw ApiError.conflict("This appointment has already been paid.");
  }

  const appointmentObjectId = appointment._id as Types.ObjectId;
  const ownerObjectId = toObjectId(ownerId);
  const doctorObjectId = (
    typeof appointment.doctorId === "object" &&
    appointment.doctorId !== null &&
    "_id" in appointment.doctorId
      ? appointment.doctorId._id
      : appointment.doctorId
  ) as Types.ObjectId;

  let payment = await Payment.findOne({
    appointmentId: appointment._id,
    status: "pending",
  })
    .sort({ createdAt: -1, _id: -1 })
    .exec();

  if (payment) {
    // Refresh the existing pending attempt with the authoritative amount.
    if (payment.amount !== fee) {
      payment.amount = fee;
      await payment.save();
    }
  } else {
    payment = await createPendingPayment(
      appointmentObjectId,
      ownerObjectId,
      doctorObjectId,
      fee
    );
  }

  const patient = appointment.patientId as unknown as LeanRecord;
  try {
    const session = await createSslcommerzSession({
      amount: fee,
      transactionId: payment.transactionId,
      bookingRef: payment.bookingRef,
      appointmentId: String(appointment._id),
      customer: {
        name: (patient?.name as string) || "Vonmed Patient",
        email: (patient?.email as string) || "patient@vonmed.example",
        phone: (patient?.phone as string) || "01700000000",
        address: (patient?.location as string) || "Dhaka",
        city: (patient?.location as string) || "Dhaka",
      },
    });
    return { gatewayUrl: session.gatewayUrl };
  } catch {
    // Mark only this attempt failed; the appointment and slot remain reserved.
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      { $set: { status: "failed" } }
    );
    throw new ApiError(502, GATEWAY_UNAVAILABLE_MESSAGE);
  }
}

/** Mark a still-pending payment as failed (browser `fail` callback). */
export async function failPendingPayment(tranId: string) {
  const payment = await Payment.findOne({ transactionId: tranId })
    .select("_id appointmentId status")
    .lean();
  if (!payment) return { appointmentId: undefined as string | undefined };
  if (payment.status === "pending") {
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      { $set: { status: "failed" } }
    );
  }
  return { appointmentId: String(payment.appointmentId) };
}

/** Mark a still-pending payment as cancelled (browser `cancel` callback). */
export async function cancelPendingPayment(tranId: string) {
  const payment = await Payment.findOne({ transactionId: tranId })
    .select("_id appointmentId status")
    .lean();
  if (!payment) return { appointmentId: undefined as string | undefined };
  if (payment.status === "pending") {
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      { $set: { status: "cancelled" } }
    );
  }
  return { appointmentId: String(payment.appointmentId) };
}

export type ConfirmPaymentOutcome =
  | "paid"
  | "already-paid"
  | "not-found"
  | "invalid"
  | "gateway-error";

export interface ConfirmPaymentResult {
  outcome: ConfirmPaymentOutcome;
  appointmentId?: string;
  tranId: string;
}

/**
 * Validate an SSLCommerz `success` / `ipn` callback server-to-server.
 *
 * Never trusts browser-supplied amount or status: the transaction must exist
 * in our database, SSLCommerz's validator must report VALID/VALIDATED for the
 * same `tran_id`, and the validated amount/currency must match our record.
 * Paid state updates are idempotent across concurrent/duplicate callbacks.
 */
export async function confirmPaymentFromGateway(
  tranId: string,
  valId?: string
): Promise<ConfirmPaymentResult> {
  const payment = await Payment.findOne({ transactionId: tranId }).lean();
  if (!payment) {
    return { outcome: "not-found", tranId };
  }

  const appointmentId = String(payment.appointmentId);
  if (payment.status === "paid") {
    return { outcome: "already-paid", appointmentId, tranId };
  }
  if (!valId) {
    return { outcome: "invalid", appointmentId, tranId };
  }

  let validation: Record<string, unknown>;
  try {
    validation = await validateSslcommerzTransaction(valId);
  } catch {
    return { outcome: "gateway-error", appointmentId, tranId };
  }

  const status = String(validation.status ?? "").toUpperCase();
  const validatedTranId = String(validation.tran_id ?? "");
  const validatedAmount = Number(validation.amount);
  const validatedCurrency = String(validation.currency ?? "").toUpperCase();

  const isValidStatus = status === "VALID" || status === "VALIDATED";
  const matchesTranId = validatedTranId === payment.transactionId;
  const matchesAmount =
    Number.isFinite(validatedAmount) &&
    Math.abs(validatedAmount - payment.amount) < 0.01;
  const matchesCurrency = validatedCurrency === "BDT";

  if (!isValidStatus || !matchesTranId || !matchesAmount || !matchesCurrency) {
    return { outcome: "invalid", appointmentId, tranId };
  }

  const paidAt = new Date();
  const gatewayResponse = cleanGatewayResponse(validation);
  const storedValId = String(validation.val_id ?? valId);

  await runInTransaction(async (session?: ClientSession) => {
    const options = session ? { session } : {};

    // Idempotent transition: only flips a non-paid record.
    await Payment.updateOne(
      { _id: payment._id, status: { $ne: "paid" } },
      {
        $set: {
          status: "paid",
          valId: storedValId,
          paidAt,
          gatewayResponse,
        },
      },
      options
    );

    const bind = <T extends { session(s: ClientSession | null): T }>(query: T): T =>
      session ? query.session(session) : query;

    const appointment = await bind(
      Appointment.findById(payment.appointmentId).select("status")
    ).lean();

    if (!appointment) return;

    if (appointment.status === "cancelled") {
      // Rare late success for a cancelled booking: record the money as paid
      // but never resurrect a cancelled appointment or double-book its slot.
      await Appointment.updateOne(
        { _id: payment.appointmentId },
        { $set: { paymentStatus: "paid" } },
        options
      );
      return;
    }

    if (appointment.status === "pending" || appointment.status === "confirmed") {
      await Appointment.updateOne(
        { _id: payment.appointmentId, status: { $in: ["pending", "confirmed"] } },
        { $set: { status: "confirmed", paymentStatus: "paid" } },
        options
      );
      return;
    }

    // in-progress / completed: keep lifecycle status, reflect payment.
    await Appointment.updateOne(
      { _id: payment.appointmentId },
      { $set: { paymentStatus: "paid" } },
      options
    );
  });

  return { outcome: "paid", appointmentId, tranId };
}

export const paymentRedirectUrls = {
  success: (appointmentId: string | undefined, tranId: string) =>
    buildFrontendUrl("/payments/success", { appointmentId, tran_id: tranId }),
  fail: (appointmentId: string | undefined, tranId: string) =>
    buildFrontendUrl("/payments/fail", { appointmentId, tran_id: tranId }),
  cancel: (appointmentId: string | undefined, tranId: string) =>
    buildFrontendUrl("/payments/cancel", { appointmentId, tran_id: tranId }),
};
