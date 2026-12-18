import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { sendResponse } from "../utils/sendResponse";
import {
  createContactTicket,
  getPublicStats,
  listFeaturedTestimonials,
} from "../services/public.service";
import type { ContactTicketInput } from "../validators/public.validator";

export const getStats = asyncHandler(async (_req: Request, res: Response) => {
  const stats = await getPublicStats();
  return sendResponse(res, 200, { stats });
});

export const getTestimonials = asyncHandler(async (req: Request, res: Response) => {
  const { limit } = req.query as unknown as { limit: number };
  const testimonials = await listFeaturedTestimonials(limit);
  return sendResponse(res, 200, { testimonials });
});

export const submitContact = asyncHandler(async (req: Request, res: Response) => {
  const ticket = await createContactTicket(req.body as ContactTicketInput);
  return sendResponse(res, 201, { ticket }, "Your message has been received. Our team will get back to you soon.");
});
