import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import {
  bookAppointment,
  cancelMyAppointment,
  getAppointmentDetail,
  listMyAppointments,
} from "../services/appointment.service";
import type {
  AppointmentListQuery,
  CancelAppointmentInput,
  CreateAppointmentInput,
} from "../validators/appointment.validator";

export const createAppointment = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await bookAppointment(
    String(user._id),
    req.body as CreateAppointmentInput
  );
  return sendResponse(res, 201, result, "Appointment booked successfully.");
});

export const getMyAppointments = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await listMyAppointments(
    String(user._id),
    req.query as unknown as AppointmentListQuery
  );
  return sendResponse(res, 200, result);
});

export const getAppointment = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await getAppointmentDetail(String(req.params.id), user);
  return sendResponse(res, 200, result);
});

export const cancelAppointment = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await cancelMyAppointment(
    String(req.params.id),
    String(user._id),
    req.body as CancelAppointmentInput
  );
  return sendResponse(res, 200, result, "Appointment cancelled.");
});
