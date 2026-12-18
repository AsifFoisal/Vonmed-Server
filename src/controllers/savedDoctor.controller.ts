import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import {
  addSavedDoctor,
  listSavedDoctors,
  removeSavedDoctor,
} from "../services/savedDoctor.service";
import type { SavedDoctorInput } from "../validators/payment.validator";

export const getSavedDoctors = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const doctors = await listSavedDoctors(String(user._id));
  return sendResponse(res, 200, { doctors });
});

export const postSavedDoctor = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await addSavedDoctor(String(user._id), req.body as SavedDoctorInput);
  return sendResponse(res, 201, result, "Specialist saved to your list.");
});

export const deleteSavedDoctor = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await removeSavedDoctor(String(user._id), String(req.params.doctorId));
  return sendResponse(res, 200, result, "Specialist removed from your saved list.");
});
