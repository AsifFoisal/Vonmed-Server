import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { sendResponse } from "../utils/sendResponse";
import { listDepartments } from "../services/department.service";

/**
 * GET /api/departments
 * Public: active departments with live doctor counts.
 * Admins (valid Bearer token): all departments, including inactive ones.
 */
export const getDepartments = asyncHandler(async (req: Request, res: Response) => {
  const departments = await listDepartments(req.user?.role === "admin");
  return sendResponse(res, 200, { departments });
});
