import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  getAdminAppointments,
  getAdminContactTickets,
  getAdminDoctors,
  getAdminTransactions,
  getAdminUsers,
  patchAdminContactTicket,
  patchAdminDoctorBadge,
  patchAdminDoctorVerify,
  patchAdminUserRole,
  patchAdminUserSuspend,
} from "../controllers/admin.controller";
import {
  adminAppointmentsQuerySchema,
  adminBadgeSchema,
  adminContactTicketUpdateSchema,
  adminContactTicketsQuerySchema,
  adminDoctorsQuerySchema,
  adminRoleSchema,
  adminSuspendUserSchema,
  adminTransactionsQuerySchema,
  adminUsersQuerySchema,
  adminVerifyDoctorSchema,
} from "../validators/admin.validator";
import { idParamSchema } from "../validators/common";

const router = Router();

// Every admin endpoint requires an authenticated admin account.
router.use(auth, requireRole("admin"), sanitizeRouteParams);

router.get("/doctors", validate(adminDoctorsQuerySchema, "query"), getAdminDoctors);
router.patch(
  "/doctors/:id/verify",
  validate(idParamSchema, "params"),
  validate(adminVerifyDoctorSchema),
  patchAdminDoctorVerify
);
router.patch(
  "/doctors/:id/badge",
  validate(idParamSchema, "params"),
  validate(adminBadgeSchema),
  patchAdminDoctorBadge
);

router.get("/users", validate(adminUsersQuerySchema, "query"), getAdminUsers);
router.patch(
  "/users/:id/suspend",
  validate(idParamSchema, "params"),
  validate(adminSuspendUserSchema),
  patchAdminUserSuspend
);
router.patch(
  "/users/:id/role",
  validate(idParamSchema, "params"),
  validate(adminRoleSchema),
  patchAdminUserRole
);

router.get(
  "/transactions",
  validate(adminTransactionsQuerySchema, "query"),
  getAdminTransactions
);
router.get(
  "/appointments",
  validate(adminAppointmentsQuerySchema, "query"),
  getAdminAppointments
);

router.get(
  "/contact-tickets",
  validate(adminContactTicketsQuerySchema, "query"),
  getAdminContactTickets
);
router.patch(
  "/contact-tickets/:id",
  validate(idParamSchema, "params"),
  validate(adminContactTicketUpdateSchema),
  patchAdminContactTicket
);

export default router;
