import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  getMyPayments,
  postConfirmPayment,
  postInitPayment,
} from "../controllers/payment.controller";
import {
  confirmPaymentSchema,
  initPaymentSchema,
} from "../validators/payment.validator";

const router = Router();

router.use(sanitizeRouteParams);

// Authenticated patient routes.
router.get("/mine", auth, requireRole("user"), getMyPayments);
router.post(
  "/init",
  auth,
  requireRole("user"),
  validate(initPaymentSchema),
  postInitPayment
);
router.post(
  "/confirm",
  auth,
  requireRole("user"),
  validate(confirmPaymentSchema),
  postConfirmPayment
);

// NOTE: POST /api/payments/webhook is mounted in app.ts with express.raw()
// before the JSON body parser so the Stripe signature can be verified.

export default router;
