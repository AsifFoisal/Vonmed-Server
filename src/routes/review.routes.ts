import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import { postReview } from "../controllers/review.controller";
import { reviewSchema } from "../validators/payment.validator";

const router = Router();

router.use(auth, requireRole("user"), sanitizeRouteParams);

router.post("/", validate(reviewSchema), postReview);

export default router;
