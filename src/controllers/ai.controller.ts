import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { sendResponse } from "../utils/sendResponse";
import { chatWithAssistant } from "../services/ai.service";
import type { AiChatRequestInput } from "../validators/ai.validator";

/** POST /api/ai/chat — public, rate-limited Vonmed AI triage assistant. */
export const postAiChat = asyncHandler(async (req: Request, res: Response) => {
  const result = await chatWithAssistant(req.body as AiChatRequestInput);
  return sendResponse(res, 200, result);
});
