import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import {
  getAdminAnalyticsSummary,
  getOperatorAnalyticsSummary,
} from "../controllers/analytics.controller";

const router = Router();

router.use(auth, sanitizeRouteParams);

// Operator practice analytics (Challenge 1)
router.get("/operator", requireRole("operator"), getOperatorAnalyticsSummary);

// Admin platform analytics
router.get("/admin", requireRole("admin"), getAdminAnalyticsSummary);

export default router;
