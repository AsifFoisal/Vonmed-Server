import crypto from "node:crypto";
import mongoose from "mongoose";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export function isValidObjectId(value: unknown): value is string {
  return typeof value === "string" && OBJECT_ID_REGEX.test(value);
}

export function toObjectId(value: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(value);
}

/** Escape user input before embedding it in a MongoDB `$regex`. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** e.g. `VM-20260214-8F3K` */
export function generateBookingRef(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 6 * 60 * 60_000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const bytes = crypto.randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += REF_ALPHABET[bytes[i]! % REF_ALPHABET.length];
  }
  return `VM-${yyyy}${mm}${dd}-${suffix}`;
}

/** e.g. `VM-<appointmentShortId>-<timestamp>` */
export function generateTransactionId(
  appointmentId: string,
  now: Date = new Date()
): string {
  const shortId = appointmentId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase();
  return `VM-${shortId}-${now.getTime()}`;
}

/** URL-safe slug: lowercase, alphanumerics separated by single hyphens. */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}
