import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  cancelAppointment,
  createAppointment,
  getAppointment,
  getMyAppointments,
} from "../controllers/appointment.controller";
import {
  downloadInvoice,
  downloadPrescription,
} from "../controllers/pdf.controller";
import {
  appointmentListQuerySchema,
  cancelAppointmentSchema,
  createAppointmentSchema,
} from "../validators/appointment.validator";
import { idParamSchema } from "../validators/common";

const router = Router();

router.use(auth, sanitizeRouteParams);

// Patient booking + history
router.post("/", requireRole("user"), validate(createAppointmentSchema), createAppointment);
router.get(
  "/mine",
  requireRole("user"),
  validate(appointmentListQuerySchema, "query"),
  getMyAppointments
);
router.patch(
  "/:id/cancel",
  requireRole("user"),
  validate(idParamSchema, "params"),
  validate(cancelAppointmentSchema),
  cancelAppointment
);

// Authenticated PDF documents: patient owner, participating doctor or admin.
router.get("/:id/invoice", validate(idParamSchema, "params"), downloadInvoice);
router.get(
  "/:id/prescription.pdf",
  validate(idParamSchema, "params"),
  downloadPrescription
);

// Shared detail: patient owner, participating doctor or admin.
router.get("/:id", validate(idParamSchema, "params"), getAppointment);

export default router;
