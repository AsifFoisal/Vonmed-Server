import { Router } from "express";
import { optionalAuth } from "../middlewares/auth";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { getDepartments } from "../controllers/department.controller";

const router = Router();

router.use(sanitizeRouteParams);

// Public directory; admin Bearer tokens receive inactive departments too.
router.get("/", optionalAuth, getDepartments);

export default router;
