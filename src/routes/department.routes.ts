import { Router } from "express";
import { auth, optionalAuth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  deleteDepartment,
  getDepartments,
  patchDepartment,
  postDepartment,
} from "../controllers/department.controller";
import {
  createDepartmentSchema,
  updateDepartmentSchema,
} from "../validators/admin.validator";
import { idParamSchema } from "../validators/common";

const router = Router();

router.use(sanitizeRouteParams);

// Public directory; admin Bearer tokens receive inactive departments too.
router.get("/", optionalAuth, getDepartments);

// Admin management
router.post(
  "/",
  auth,
  requireRole("admin"),
  validate(createDepartmentSchema),
  postDepartment
);
router.patch(
  "/:id",
  auth,
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(updateDepartmentSchema),
  patchDepartment
);
router.delete(
  "/:id",
  auth,
  requireRole("admin"),
  validate(idParamSchema, "params"),
  deleteDepartment
);

export default router;
