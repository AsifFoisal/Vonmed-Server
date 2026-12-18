import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import { sendResponse } from "../utils/sendResponse";
import { uploadImageToImgbb } from "../services/upload.service";

/**
 * POST /api/uploads (multipart/form-data, field `image`)
 * Auth required. Accepts JPG/PNG/WebP up to 5 MB and returns an ImgBB URL.
 */
export const uploadImage = asyncHandler(async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    throw ApiError.badRequest("Please choose an image to upload.", [
      { path: "image", message: "Please choose an image to upload." },
    ]);
  }

  const result = await uploadImageToImgbb({
    buffer: file.buffer,
    mimetype: file.mimetype,
    originalname: file.originalname,
  });

  return sendResponse(res, 201, result, "Image uploaded successfully.");
});
