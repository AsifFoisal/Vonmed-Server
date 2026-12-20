import type { Request, Response } from "express";
import { env } from "../config/env";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import {
  confirmPaymentForPatient,
  handleStripeWebhookEvent,
  initPayment,
  listMyPayments,
} from "../services/payment.service";
import { constructStripeWebhookEvent } from "../services/stripe.service";
import type {
  ConfirmPaymentInput,
  InitPaymentInput,
} from "../validators/payment.validator";

export const getMyPayments = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const payments = await listMyPayments(String(user._id));
  return sendResponse(res, 200, { payments });
});

export const postInitPayment = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await initPayment(String(user._id), req.body as InitPaymentInput);
  return sendResponse(res, 200, result, "Payment session created.");
});

/** POST /api/payments/confirm — sync-verify a Stripe Session after redirect. */
export const postConfirmPayment = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const { sessionId } = req.body as ConfirmPaymentInput;
  const result = await confirmPaymentForPatient(String(user._id), sessionId);
  return sendResponse(res, 200, result, "Payment status checked.");
});

/**
 * POST /api/payments/webhook — Stripe server-to-server notification.
 * Mounted with express.raw() before the JSON parser so the signature can be
 * verified against the exact request bytes. Always returns 2xx for handled
 * events so Stripe does not retry successful deliveries.
 */
export const paymentWebhook = asyncHandler(async (req: Request, res: Response) => {
  if (!env.STRIPE_CONFIGURED || !env.STRIPE_WEBHOOK_CONFIGURED) {
    res.status(503).json({
      success: false,
      message: "Stripe webhook is not configured.",
    });
    return;
  }

  const signatureHeader = req.headers["stripe-signature"];
  const signature = Array.isArray(signatureHeader)
    ? signatureHeader[0]
    : signatureHeader;

  if (!signature || !Buffer.isBuffer(req.body)) {
    res.status(400).json({
      success: false,
      message: "Missing Stripe signature or raw request body.",
    });
    return;
  }

  let event;
  try {
    event = constructStripeWebhookEvent(req.body, signature);
  } catch {
    res.status(400).json({
      success: false,
      message: "Invalid Stripe webhook signature.",
    });
    return;
  }

  await handleStripeWebhookEvent(event);
  res.status(200).json({ received: true });
});
