import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import {
  changeAdminUserRole,
  listAdminAppointments,
  listAdminContactTickets,
  listAdminDoctors,
  listAdminTransactions,
  listAdminUsers,
  setAdminDoctorBadge,
  suspendAdminUser,
  updateAdminContactTicket,
  verifyAdminDoctor,
} from "../services/admin.service";
import type {
  AdminAppointmentsQuery,
  AdminBadgeInput,
  AdminContactTicketUpdateInput,
  AdminContactTicketsQuery,
  AdminDoctorsQuery,
  AdminRoleInput,
  AdminSuspendInput,
  AdminTransactionsQuery,
  AdminUsersQuery,
  AdminVerifyDoctorInput,
} from "../validators/admin.validator";

export const getAdminDoctors = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await listAdminDoctors(
      req.query as unknown as AdminDoctorsQuery
    );
    return sendResponse(res, 200, result);
  }
);

export const patchAdminDoctorVerify = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await verifyAdminDoctor(
      String(req.params.id),
      req.body as AdminVerifyDoctorInput
    );
    return sendResponse(res, 200, result, "Doctor verification updated.");
  }
);

export const patchAdminDoctorBadge = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await setAdminDoctorBadge(
      String(req.params.id),
      req.body as AdminBadgeInput
    );
    return sendResponse(res, 200, result, "Doctor badge updated.");
  }
);

export const getAdminUsers = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await listAdminUsers(
      req.query as unknown as AdminUsersQuery
    );
    return sendResponse(res, 200, result);
  }
);

export const patchAdminUserSuspend = asyncHandler(
  async (req: Request, res: Response) => {
    const admin = getAuthUser(req);
    const result = await suspendAdminUser(
      String(req.params.id),
      req.body as AdminSuspendInput,
      String(admin._id)
    );
    return sendResponse(res, 200, result, "User suspension updated.");
  }
);

export const patchAdminUserRole = asyncHandler(
  async (req: Request, res: Response) => {
    const admin = getAuthUser(req);
    const result = await changeAdminUserRole(
      String(req.params.id),
      req.body as AdminRoleInput,
      String(admin._id)
    );
    return sendResponse(res, 200, result, "User role updated.");
  }
);

export const getAdminTransactions = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await listAdminTransactions(
      req.query as unknown as AdminTransactionsQuery
    );
    return sendResponse(res, 200, result);
  }
);

export const getAdminAppointments = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await listAdminAppointments(
      req.query as unknown as AdminAppointmentsQuery
    );
    return sendResponse(res, 200, result);
  }
);

export const getAdminContactTickets = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await listAdminContactTickets(
      req.query as unknown as AdminContactTicketsQuery
    );
    return sendResponse(res, 200, result);
  }
);

export const patchAdminContactTicket = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await updateAdminContactTicket(
      String(req.params.id),
      req.body as AdminContactTicketUpdateInput
    );
    return sendResponse(res, 200, result, "Contact ticket updated.");
  }
);
