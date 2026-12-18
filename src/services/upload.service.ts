import axios from "axios";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type DetectedImageType = "jpeg" | "png" | "webp";

/**
 * Inspect magic bytes to confirm the upload really is a JPEG, PNG or WebP
 * image regardless of the client-declared mimetype or file extension.
 */
export function detectImageType(buffer: Buffer): DetectedImageType | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export interface UploadResult {
  url: string;
  thumb?: string;
}

/**
 * Upload an image buffer to ImgBB using the server-side API key. The key is
 * never logged, echoed back, or exposed to clients.
 */
export async function uploadImageToImgbb(file: {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
}): Promise<UploadResult> {
  if (!file.buffer || file.buffer.length === 0) {
    throw ApiError.badRequest("The uploaded image is empty. Please choose another image.", [
      { path: "image", message: "The uploaded image is empty." },
    ]);
  }
  if (file.buffer.length > MAX_UPLOAD_BYTES) {
    throw ApiError.badRequest("Image must be 5 MB or smaller.", [
      { path: "image", message: "Image must be 5 MB or smaller." },
    ]);
  }
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
    throw ApiError.badRequest("Only JPG, PNG or WebP images are allowed.", [
      { path: "image", message: "Only JPG, PNG or WebP images are allowed." },
    ]);
  }
  if (!detectImageType(file.buffer)) {
    throw ApiError.badRequest(
      "The uploaded file is not a valid JPG, PNG or WebP image.",
      [{ path: "image", message: "The uploaded file is not a valid image." }]
    );
  }

  const form = new URLSearchParams();
  form.set("image", file.buffer.toString("base64"));
  form.set(
    "name",
    (file.originalname || "vonmed-upload").replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 60)
  );

  let data: Record<string, unknown> | null = null;
  try {
    const response = await axios.post(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`,
      form.toString(),
      {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        timeout: 30_000,
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      }
    );
    data = (response.data as Record<string, unknown>) ?? null;
  } catch {
    // Never surface ImgBB/axios error details (they can include the request URL
    // with the API key). Fall through to the clean 502 error below.
    throw new ApiError(
      502,
      "We could not upload your image right now. Please try again in a moment."
    );
  }

  const payload =
    data && typeof data.data === "object" && data.data !== null
      ? (data.data as Record<string, unknown>)
      : null;
  const url =
    payload && typeof payload.url === "string" && /^https?:\/\//i.test(payload.url)
      ? payload.url
      : "";
  const thumbObj =
    payload && typeof payload.thumb === "object" && payload.thumb !== null
      ? (payload.thumb as Record<string, unknown>)
      : null;
  const thumb =
    thumbObj && typeof thumbObj.url === "string" && /^https?:\/\//i.test(thumbObj.url)
      ? thumbObj.url
      : undefined;

  if (!url || (data && data.success === false)) {
    throw new ApiError(
      502,
      "We could not upload your image right now. Please try again in a moment."
    );
  }

  return thumb ? { url, thumb } : { url };
}
