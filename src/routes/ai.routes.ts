import { Router } from "express";
import { postAiChat } from "../controllers/ai.controller";
import { aiRateLimiter } from "../middlewares/rateLimits";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import { aiChatRequestSchema } from "../validators/ai.validator";

/** Mounted at `/api/ai` — public AI assistant endpoints. */
const router = Router();

router.use(sanitizeRouteParams);

router.post(
  "/chat",
  aiRateLimiter,
  validate(aiChatRequestSchema),
  postAiChat
);

export default router;
