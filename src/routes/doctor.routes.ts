import { Router } from "express";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  getDoctor,
  getDoctorAvailableSlots,
  getDoctors,
  getFeaturedDoctors,
} from "../controllers/doctor.controller";
import {
  doctorIdParamSchema,
  doctorListQuerySchema,
  doctorSlotsQuerySchema,
  featuredDoctorsQuerySchema,
} from "../validators/doctor.validator";

const router = Router();

router.use(sanitizeRouteParams);

router.get("/featured", validate(featuredDoctorsQuerySchema, "query"), getFeaturedDoctors);
router.get(
  "/:id/slots",
  validate(doctorIdParamSchema, "params"),
  validate(doctorSlotsQuerySchema, "query"),
  getDoctorAvailableSlots
);
router.get("/:id", validate(doctorIdParamSchema, "params"), getDoctor);
router.get("/", validate(doctorListQuerySchema, "query"), getDoctors);

export default router;
