import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import {
  getMe,
  googleAuthUser,
  loginUser,
  registerUser,
} from "../services/auth.service";
import type {
  GoogleAuthInput,
  LoginInput,
  RegisterInput,
} from "../validators/auth.validator";

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await registerUser(req.body as RegisterInput);
  return sendResponse(res, 201, result, "Account created successfully.");
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = await loginUser(req.body as LoginInput);
  return sendResponse(res, 200, result, "Signed in successfully.");
});

export const googleAuth = asyncHandler(async (req: Request, res: Response) => {
  const result = await googleAuthUser(req.body as GoogleAuthInput);
  return sendResponse(res, 200, result, "Signed in with Google.");
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await getMe(String(getAuthUser(req)._id));
  return sendResponse(res, 200, { user });
});
