import type { ClientSession, Types } from "mongoose";
import type Stripe from "stripe";
import { env } from "../config/env";
import { runInTransaction } from "../config/db";
import { Appointment, Payment } from "../models";
import { isDuplicateKeyError } from "../middlewares/sanitize";
import { ApiError } from "../utils/ApiError";
import { todayDhaka } from "../utils/dates";
import {
  generateBookingRef,
  generateTransactionId,
  isValidObjectId,
  toObjectId,
} from "../utils/ids";
import type { InitPaymentInput } from "../validators/payment.validator";
import {
  cleanStripeSession,
  computeStripeCharge,
  createStripeCheckoutSession,
  expireStripeCheckoutSession,
  getStripePaymentIntentId,
  invalidateStripeRevenueCache,
  retrieveStripeCheckoutSession,
  type StripeCharge,
} from "./stripe.service";
import { serializePayment } from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanRecord = Record<string, any>;

const GATEWAY_UNAVAILABLE_MESSAGE =
  "We could not connect to the payment gateway right now. Please try again in a moment.";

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
  amount: number,
  charge: StripeCharge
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
        provider: "stripe",
        transactionId: generateTransactionId(String(appointmentId), now),
        bookingRef: generateBookingRef(now),
        chargeAmount: charge.amount,
        chargeCurrency: charge.currency,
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
 * Initialise a Stripe-hosted Checkout payment for a pending, unpaid
 * appointment owned by the caller.
 *
 * The amount is always taken from the appointment (`fee`) and the requested
 * payment record — never from the client. An existing pending Payment record
 * (and its still-open Checkout Session, when the charge matches) is reused so
 * repeated clicks do not create duplicate bookings or sessions; a gateway
 * failure marks that attempt failed and the next call starts fresh.
 */
export async function initPayment(patientId: string, input: InitPaymentInput) {
  if (!env.STRIPE_CONFIGURED) {
    throw new ApiError(
      503,
      "Online payments are unavailable until Stripe credentials are configured."
    );
  }

  const appointment = await Appointment.findById(input.appointmentId)
    .populate({ path: "patientId", select: "name email phone location" })
    .populate({ path: "doctorId", select: "name" })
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

  const charge = computeStripeCharge(fee);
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

  if (!payment) {
    payment = await createPendingPayment(
      appointmentObjectId,
      ownerObjectId,
      doctorObjectId,
      fee,
      charge
    );
  }

  const paymentId = String(payment._id);

  // Reuse a still-open Checkout Session when the amount hasn't changed.
  if (payment.stripeSessionId) {
    let existingSession: Stripe.Checkout.Session | null = null;
    try {
      existingSession = await retrieveStripeCheckoutSession(payment.stripeSessionId);
    } catch {
      existingSession = null;
    }

    if (
      existingSession &&
      existingSession.metadata?.paymentId === paymentId
    ) {
      if (existingSession.payment_status === "paid") {
        await confirmPaymentFromSession(existingSession);
        throw ApiError.conflict("This appointment has already been paid.");
      }
      if (existingSession.status === "complete") {
        throw ApiError.conflict(
          "Your payment is still processing. Please wait a moment and try again."
        );
      }

      const sessionMatchesCharge =
        existingSession.amount_total === charge.amount &&
        String(existingSession.currency ?? "").toLowerCase() === charge.currency;
      const sessionIsOpen =
        existingSession.status === "open" && Boolean(existingSession.url);

      if (sessionIsOpen && sessionMatchesCharge && existingSession.url) {
        await Payment.updateOne(
          { _id: payment._id, status: "pending" },
          {
            $set: {
              amount: fee,
              provider: "stripe",
              chargeAmount: charge.amount,
              chargeCurrency: charge.currency,
            },
          }
        );
        return { gatewayUrl: existingSession.url };
      }

      if (sessionIsOpen) {
        await expireStripeCheckoutSession(existingSession.id).catch(() => {});
      }
    }
  }

  const patient = appointment.patientId as unknown as LeanRecord;
  const doctor = appointment.doctorId as unknown as LeanRecord;

  try {
    const session = await createStripeCheckoutSession({
      paymentId,
      appointmentId: String(appointment._id),
      transactionId: payment.transactionId,
      bookingRef: payment.bookingRef,
      amountBdt: fee,
      doctorName: (doctor?.name as string) || "Specialist",
      customerEmail: (patient?.email as string) || undefined,
    });

    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          amount: fee,
          provider: "stripe",
          chargeAmount: session.charge.amount,
          chargeCurrency: session.charge.currency,
          stripeSessionId: session.sessionId,
        },
        $unset: { valId: "", stripePaymentIntentId: "" },
      }
    );

    return { gatewayUrl: session.gatewayUrl };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Mark only this attempt failed; the appointment and slot remain reserved.
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      { $set: { status: "failed" } }
    );
    throw new ApiError(502, GATEWAY_UNAVAILABLE_MESSAGE);
  }
}

export type ConfirmPaymentOutcome =
  | "paid"
  | "already-paid"
  | "not-found"
  | "invalid"
  | "pending"
  | "gateway-error";

export interface ConfirmPaymentResult {
  outcome: ConfirmPaymentOutcome;
  appointmentId?: string;
  tranId?: string;
}

async function findPaymentForSession(session: Stripe.Checkout.Session) {
  const metadata = session.metadata ?? {};

  if (metadata.paymentId && isValidObjectId(metadata.paymentId)) {
    const payment = await Payment.findById(metadata.paymentId).lean();
    if (payment) return payment;
  }
  const bySessionId = await Payment.findOne({ stripeSessionId: session.id }).lean();
  if (bySessionId) return bySessionId;

  if (session.client_reference_id) {
    const byReference = await Payment.findOne({
      transactionId: session.client_reference_id,
    }).lean();
    if (byReference) return byReference;
  }
  if (metadata.transactionId) {
    return Payment.findOne({ transactionId: metadata.transactionId }).lean();
  }
  return null;
}

/**
 * Validate a Stripe Checkout Session server-to-server and apply the paid /
 * confirmed transition idempotently.
 *
 * Never trusts browser-supplied amount or status: the payment must exist in
 * our database, the Session metadata must point at the same payment,
 * appointment and transaction, `payment_status` must be `paid`, and the
 * charged amount/currency must match the values stored when the Session was
 * created. Duplicate webhook/confirm calls are safe.
 */
export async function confirmPaymentFromSession(
  session: Stripe.Checkout.Session
): Promise<ConfirmPaymentResult> {
  const payment = await findPaymentForSession(session);
  if (!payment) {
    return { outcome: "not-found" };
  }

  const appointmentId = String(payment.appointmentId);
  const tranId = payment.transactionId;

  if (payment.status === "paid") {
    return { outcome: "already-paid", appointmentId, tranId };
  }
  if (payment.provider !== "stripe") {
    return { outcome: "invalid", appointmentId, tranId };
  }

  const metadata = session.metadata ?? {};
  const metadataMatches =
    metadata.paymentId === String(payment._id) &&
    metadata.appointmentId === appointmentId &&
    metadata.transactionId === payment.transactionId &&
    session.client_reference_id === payment.transactionId;
  if (!metadataMatches) {
    return { outcome: "invalid", appointmentId, tranId };
  }

  if (session.status !== "complete" || session.payment_status !== "paid") {
    return { outcome: "pending", appointmentId, tranId };
  }

  const expectedAmount = Number(payment.chargeAmount);
  const expectedCurrency = String(payment.chargeCurrency ?? "").toLowerCase();
  const sessionAmount = Number(session.amount_total);
  const sessionCurrency = String(session.currency ?? "").toLowerCase();

  if (
    !Number.isFinite(expectedAmount) ||
    expectedAmount <= 0 ||
    !expectedCurrency ||
    sessionAmount !== expectedAmount ||
    sessionCurrency !== expectedCurrency
  ) {
    return { outcome: "invalid", appointmentId, tranId };
  }

  const paidAt = new Date();
  const gatewayResponse = cleanStripeSession(session);
  const paymentIntentId = getStripePaymentIntentId(session);

  await runInTransaction(async (txSession?: ClientSession) => {
    const options = txSession ? { session: txSession } : {};

    // Idempotent transition: only flips a non-paid record.
    await Payment.updateOne(
      { _id: payment._id, status: { $ne: "paid" } },
      {
        $set: {
          status: "paid",
          stripeSessionId: session.id,
          ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
          paidAt,
          gatewayResponse,
        },
      },
      options
    );

    const bind = <T extends { session(s: ClientSession | null): T }>(query: T): T =>
      txSession ? query.session(txSession) : query;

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

  invalidateStripeRevenueCache();
  return { outcome: "paid", appointmentId, tranId };
}

/**
 * Sync-confirm endpoint used by the success page right after Stripe redirects
 * back, closing the race window before the webhook is delivered.
 */
export async function confirmPaymentForPatient(
  patientId: string,
  sessionId: string
): Promise<ConfirmPaymentResult> {
  let session: Stripe.Checkout.Session;
  try {
    session = await retrieveStripeCheckoutSession(sessionId);
  } catch {
    return { outcome: "gateway-error" };
  }

  const payment = await findPaymentForSession(session);
  if (!payment) {
    return { outcome: "not-found" };
  }
  if (String(payment.patientId) !== String(patientId)) {
    throw ApiError.forbidden();
  }

  return confirmPaymentFromSession(session);
}

/** Mark the pending attempt failed for an expired / async-failed Session. */
export async function markStripeSessionFailed(
  session: Stripe.Checkout.Session
): Promise<void> {
  const paymentId = session.metadata?.paymentId;
  const payment =
    paymentId && isValidObjectId(paymentId)
      ? await Payment.findById(paymentId).select("_id stripeSessionId status").lean()
      : await Payment.findOne({ stripeSessionId: session.id })
          .select("_id stripeSessionId status")
          .lean();

  if (!payment || payment.status !== "pending") return;
  // Ignore stale events from an older Session once a new one replaces it.
  if (payment.stripeSessionId && payment.stripeSessionId !== session.id) return;

  await Payment.updateOne(
    { _id: payment._id, status: "pending" },
    { $set: { status: "failed" } }
  );
}

/** Handle verified Stripe webhook events (fulfilment side effects). */
export async function handleStripeWebhookEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      await confirmPaymentFromSession(session);
      return;
    }
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session;
      await markStripeSessionFailed(session);
      return;
    }
    default:
      return;
  }
}
