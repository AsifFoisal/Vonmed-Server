import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  getMyPayments,
  paymentCancel,
  paymentFail,
  paymentIpn,
  paymentSuccess,
  postInitPayment,
} from "../controllers/payment.controller";
import {
  initPaymentSchema,
  paymentCallbackSchema,
} from "../validators/payment.validator";

const router = Router();

router.use(sanitizeRouteParams);

// Authenticated patient routes
router.get("/mine", auth, requireRole("user"), getMyPayments);
router.post(
  "/init",
  auth,
  requireRole("user"),
  validate(initPaymentSchema),
  postInitPayment
);

// SSLCommerz callbacks (validated server-to-server; never trusted directly)
router.post("/success", validate(paymentCallbackSchema), paymentSuccess);
router.post("/fail", validate(paymentCallbackSchema), paymentFail);
router.post("/cancel", validate(paymentCallbackSchema), paymentCancel);
router.post("/ipn", validate(paymentCallbackSchema), paymentIpn);

export default router;
