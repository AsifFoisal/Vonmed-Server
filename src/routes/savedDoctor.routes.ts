import { Router } from "express";
import { auth } from "../middlewares/auth";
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

// Available to any signed-in account; the list is always scoped to req.user.
router.use(auth, sanitizeRouteParams);

router.get("/", getSavedDoctors);
router.post("/", validate(savedDoctorSchema), postSavedDoctor);
router.delete("/:doctorId", validate(doctorIdParamSchema, "params"), deleteSavedDoctor);

export default router;
