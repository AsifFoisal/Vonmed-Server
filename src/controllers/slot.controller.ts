import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import { sendResponse } from "../utils/sendResponse";
import {
  createSlot,
  deleteSlot,
  listMySlots,
  updateSlot,
} from "../services/slot.service";
import type {
  CreateSlotInput,
  UpdateSlotInput,
} from "../validators/slot.validator";

export const postSlot = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const slot = await createSlot(String(user._id), req.body as CreateSlotInput);
  return sendResponse(res, 201, { slot }, "Consultation slot created.");
});

export const getMySlots = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const { from, to } = req.query as unknown as { from?: string; to?: string };
  const slots = await listMySlots(String(user._id), from, to);
  return sendResponse(res, 200, { slots });
});

export const patchSlot = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const slot = await updateSlot(
    String(req.params.id),
    String(user._id),
    req.body as UpdateSlotInput
  );
  return sendResponse(res, 200, { slot }, "Consultation slot updated.");
});

export const removeSlot = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const result = await deleteSlot(String(req.params.id), String(user._id));
  return sendResponse(res, 200, result, "Consultation slot deleted.");
});
