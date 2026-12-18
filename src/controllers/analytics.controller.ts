import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import { getOperatorAnalytics } from "../services/analytics.service";

/** GET /api/analytics/operator — self-scoped practice analytics (Challenge 1). */
export const getOperatorAnalyticsSummary = asyncHandler(
  async (req: Request, res: Response) => {
    const user = getAuthUser(req);
    const analytics = await getOperatorAnalytics(String(user._id));
    return sendResponse(res, 200, analytics);
  }
);
