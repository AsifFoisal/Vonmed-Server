import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import { changeMyPassword, updateMyProfile } from "../services/user.service";
import type {
  ChangePasswordInput,
  UpdateProfileInput,
} from "../validators/user.validator";

export const updateMe = asyncHandler(async (req: Request, res: Response) => {
  const user = await updateMyProfile(getAuthUser(req), req.body as UpdateProfileInput);
  return sendResponse(res, 200, { user }, "Profile updated successfully.");
});

export const updateMyPassword = asyncHandler(async (req: Request, res: Response) => {
  const result = await changeMyPassword(getAuthUser(req), req.body as ChangePasswordInput);
  return sendResponse(res, 200, result, "Password updated successfully.");
});
