import { Router } from "express";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  getStats,
  getTestimonials,
  submitContact,
} from "../controllers/public.controller";
import {
  contactTicketSchema,
  publicLimitQuerySchema,
} from "../validators/public.validator";

/** Mounted at `/api` — hosts the public stats, testimonial and contact routes. */
const router = Router();

router.use(sanitizeRouteParams);

router.get("/stats/public", getStats);
router.get(
  "/testimonials",
  validate(publicLimitQuerySchema(8, 12), "query"),
  getTestimonials
);
router.post("/contact", validate(contactTicketSchema), submitContact);

export default router;
