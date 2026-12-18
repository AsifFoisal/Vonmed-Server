import { Router } from "express";
import { auth } from "../middlewares/auth";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import { updateMe, updateMyPassword } from "../controllers/user.controller";
import {
  changePasswordSchema,
  updateProfileSchema,
} from "../validators/user.validator";

const router = Router();

router.use(auth, sanitizeRouteParams);

router.patch("/me", validate(updateProfileSchema), updateMe);
router.patch("/me/password", validate(changePasswordSchema), updateMyPassword);

export default router;
