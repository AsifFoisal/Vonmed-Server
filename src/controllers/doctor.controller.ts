import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { sendResponse } from "../utils/sendResponse";
import {
  getDoctorDetail,
  getDoctorSlots,
  listDoctors,
  listFeaturedDoctors,
} from "../services/doctor.service";
import type {
  DoctorListQuery,
  DoctorSlotsQuery,
  FeaturedDoctorsQuery,
} from "../validators/doctor.validator";

export const getDoctors = asyncHandler(async (req: Request, res: Response) => {
  const result = await listDoctors(req.query as unknown as DoctorListQuery);
  return sendResponse(res, 200, result);
});

export const getFeaturedDoctors = asyncHandler(async (req: Request, res: Response) => {
  const { limit } = req.query as unknown as FeaturedDoctorsQuery;
  const doctors = await listFeaturedDoctors(limit);
  return sendResponse(res, 200, { doctors });
});

export const getDoctor = asyncHandler(async (req: Request, res: Response) => {
  const result = await getDoctorDetail(String(req.params.id));
  return sendResponse(res, 200, result);
});

export const getDoctorAvailableSlots = asyncHandler(async (req: Request, res: Response) => {
  const { date } = req.query as unknown as DoctorSlotsQuery;
  const slots = await getDoctorSlots(String(req.params.id), date);
  return sendResponse(res, 200, { slots });
});
