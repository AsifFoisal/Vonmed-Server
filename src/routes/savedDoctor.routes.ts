import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  deleteSavedDoctor,
  getSavedDoctors,
  postSavedDoctor,
} from "../controllers/savedDoctor.controller";
import { savedDoctorSchema } from "../validators/payment.validator";
import { doctorIdParamSchema } from "../validators/common";

const router = Router();

// Saved-specialists endpoints are patient-only (role: "user").
router.use(auth, requireRole("user"), sanitizeRouteParams);

router.get("/", getSavedDoctors);
router.post("/", validate(savedDoctorSchema), postSavedDoctor);
router.delete("/:doctorId", validate(doctorIdParamSchema, "params"), deleteSavedDoctor);

export default router;
