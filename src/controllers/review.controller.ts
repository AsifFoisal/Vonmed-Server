import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import { createReview } from "../services/review.service";
import type { ReviewInput } from "../validators/payment.validator";

export const postReview = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await createReview(String(user._id), req.body as ReviewInput);
  return sendResponse(res, 201, result, "Thank you for your review.");
});
