import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getAuthUser } from "../utils/authUser";
import {
  generateInvoicePdf,
  generatePrescriptionPdf,
} from "../services/pdf.service";

function sendPdf(res: Response, buffer: Buffer, filename: string): void {
  res.status(200);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${filename.replace(/["\\\r\n]/g, "")}"`
  );
  res.setHeader("Content-Length", String(buffer.length));
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(buffer);
}

/** GET /api/appointments/:id/invoice — authenticated participants/admin. */
export const downloadInvoice = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const { buffer, filename } = await generateInvoicePdf(String(req.params.id), user);
  sendPdf(res, buffer, filename);
});

/** GET /api/appointments/:id/prescription.pdf — authenticated participants/admin. */
export const downloadPrescription = asyncHandler(async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const { buffer, filename } = await generatePrescriptionPdf(String(req.params.id), user);
  sendPdf(res, buffer, filename);
});
