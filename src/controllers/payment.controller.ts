import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import {
  cancelPendingPayment,
  confirmPaymentFromGateway,
  failPendingPayment,
  initPayment,
  listMyPayments,
  paymentRedirectUrls,
} from "../services/payment.service";
import type {
  InitPaymentInput,
  PaymentCallbackInput,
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

/* -------------------------------------------------------------------------- */
/* SSLCommerz browser / IPN callbacks (unauthenticated, form-encoded posts)   */
/* -------------------------------------------------------------------------- */

/** POST /api/payments/success — validate server-side, then redirect to UI. */
export const paymentSuccess = asyncHandler(async (req: Request, res: Response) => {
  const { tran_id, val_id } = req.body as PaymentCallbackInput;
  const result = await confirmPaymentFromGateway(tran_id, val_id);

  if (result.outcome === "paid" || result.outcome === "already-paid") {
    res.redirect(303, paymentRedirectUrls.success(result.appointmentId, tran_id));
    return;
  }
  res.redirect(303, paymentRedirectUrls.fail(result.appointmentId, tran_id));
});

/** POST /api/payments/ipn — server-to-server notification; plain "OK" on success. */
export const paymentIpn = asyncHandler(async (req: Request, res: Response) => {
  const { tran_id, val_id } = req.body as PaymentCallbackInput;
  const result = await confirmPaymentFromGateway(tran_id, val_id);

  if (result.outcome === "paid" || result.outcome === "already-paid") {
    res.status(200).type("text/plain").send("OK");
    return;
  }
  if (result.outcome === "gateway-error") {
    res.status(502).type("text/plain").send("Gateway validation unavailable");
    return;
  }
  if (result.outcome === "not-found") {
    res.status(400).type("text/plain").send("Unknown transaction");
    return;
  }
  res.status(400).type("text/plain").send("Invalid transaction");
});

/** POST /api/payments/fail — mark pending attempt failed; booking stays reserved. */
export const paymentFail = asyncHandler(async (req: Request, res: Response) => {
  const { tran_id } = req.body as PaymentCallbackInput;
  const result = await failPendingPayment(tran_id);
  res.redirect(303, paymentRedirectUrls.fail(result.appointmentId, tran_id));
});

/** POST /api/payments/cancel — mark pending attempt cancelled; redirect to UI. */
export const paymentCancel = asyncHandler(async (req: Request, res: Response) => {
  const { tran_id } = req.body as PaymentCallbackInput;
  const result = await cancelPendingPayment(tran_id);
  res.redirect(303, paymentRedirectUrls.cancel(result.appointmentId, tran_id));
});
