import { Router } from "express";
import { auth } from "../middlewares/auth";
import { authRateLimiter } from "../middlewares/rateLimits";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import { googleAuth, login, me, register } from "../controllers/auth.controller";
import {
  googleAuthSchema,
  loginSchema,
  registerSchema,
} from "../validators/auth.validator";

const router = Router();

router.use(authRateLimiter, sanitizeRouteParams);

router.post("/register", validate(registerSchema), register);
router.post("/login", validate(loginSchema), login);
router.post("/google", validate(googleAuthSchema), googleAuth);
router.get("/me", auth, me);

export default router;
