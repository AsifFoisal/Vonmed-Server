import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { sendResponse } from "../utils/sendResponse";
import {
  createDepartment,
  deactivateDepartment,
  listDepartments,
  updateDepartment,
} from "../services/department.service";
import type {
  CreateDepartmentInput,
  UpdateDepartmentInput,
} from "../validators/admin.validator";

/**
 * GET /api/departments
 * Public: active departments with live doctor counts.
 * Admins (valid Bearer token): all departments, including inactive ones.
 */
export const getDepartments = asyncHandler(async (req: Request, res: Response) => {
  const departments = await listDepartments(req.user?.role === "admin");
  return sendResponse(res, 200, { departments });
});

/** POST /api/departments (admin) */
export const postDepartment = asyncHandler(
  async (req: Request, res: Response) => {
    const department = await createDepartment(
      req.body as CreateDepartmentInput
    );
    return sendResponse(res, 201, { department }, "Department created.");
  }
);

/** PATCH /api/departments/:id (admin) */
export const patchDepartment = asyncHandler(
  async (req: Request, res: Response) => {
    const department = await updateDepartment(
      String(req.params.id),
      req.body as UpdateDepartmentInput
    );
    return sendResponse(res, 200, { department }, "Department updated.");
  }
);

/** DELETE /api/departments/:id (admin) — soft delete (`isActive: false`). */
export const deleteDepartment = asyncHandler(
  async (req: Request, res: Response) => {
    const department = await deactivateDepartment(String(req.params.id));
    return sendResponse(res, 200, { department }, "Department deactivated.");
  }
);
