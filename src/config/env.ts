import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const httpUrl = z
  .string()
  .trim()
  .min(1, "is required")
  .transform((value, ctx) => {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("unsupported protocol");
      }
      return value.replace(/\/+$/, "");
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "must be a valid http(s) URL",
      });
      return z.NEVER;
    }
  });

const originList = z
  .string()
  .trim()
  .min(1, "is required")
  .transform((value, ctx) => {
    const origins = value
      .split(",")
      .map((item) => item.trim().replace(/\/+$/, ""))
      .filter(Boolean);
    if (origins.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "must contain at least one origin",
      });
      return z.NEVER;
    }
    for (const origin of origins) {
      try {
        const parsed = new URL(origin);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("unsupported protocol");
        }
        if (parsed.origin !== origin) {
          throw new Error("origin must not include a path");
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `contains an invalid origin ("${origin}")`,
        });
        return z.NEVER;
      }
    }
    return origins;
  });

const rawEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().trim().min(1, "is required"),
  JWT_SECRET: z.string().min(1, "is required"),
  JWT_EXPIRES_IN: z.string().trim().min(1).default("7d"),
  FRONTEND_URL: originList.default("http://localhost:3000"),
  BACKEND_URL: httpUrl.default("http://localhost:5000"),
  GOOGLE_CLIENT_ID: z.string().trim().min(1, "is required"),
  GEMINI_API_KEY: z.string().trim().min(1, "is required"),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.0-flash"),
  IMGBB_API_KEY: z.string().trim().min(1, "is required"),
  STRIPE_SECRET_KEY: z.string().trim().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().trim().default(""),
  /**
   * Stripe does not support BDT as a presentment currency, so consultation
   * fees (stored in BDT) are converted to USD when creating Checkout Sessions.
   * Default: 1 USD = 120 BDT. Tune this to your live exchange rate.
   */
  STRIPE_BDT_PER_USD: z.preprocess(
    (value) =>
      value === undefined ||
      value === null ||
      (typeof value === "string" && value.trim() === "")
        ? undefined
        : value,
    z.coerce.number().positive().default(120)
  ),
  ADMIN_NAME: z.string().trim().min(1).default("Vonmed Admin"),
  ADMIN_EMAIL: z.string().trim().toLowerCase().email().default("admin@vonmed.com"),
  ADMIN_PASSWORD: z.string().min(1).default("Admin@1234"),
});

const parsed = rawEnvSchema.safeParse(process.env);

if (!parsed.success) {
  // Never print values — only variable names and validation messages.
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration — ${details}`);
}

const raw = parsed.data;

export const env = {
  NODE_ENV: raw.NODE_ENV,
  IS_PRODUCTION: raw.NODE_ENV === "production",
  IS_TEST: raw.NODE_ENV === "test",
  PORT: raw.PORT,
  MONGODB_URI: raw.MONGODB_URI,
  JWT_SECRET: raw.JWT_SECRET,
  JWT_EXPIRES_IN: raw.JWT_EXPIRES_IN,
  /** Allowed CORS origins (comma-separated FRONTEND_URL). */
  FRONTEND_URL: raw.FRONTEND_URL,
  frontendOrigins: raw.FRONTEND_URL as string[],
  primaryFrontendUrl: (raw.FRONTEND_URL as string[])[0],
  BACKEND_URL: raw.BACKEND_URL,
  GOOGLE_CLIENT_ID: raw.GOOGLE_CLIENT_ID,
  GEMINI_API_KEY: raw.GEMINI_API_KEY,
  GEMINI_MODEL: raw.GEMINI_MODEL,
  IMGBB_API_KEY: raw.IMGBB_API_KEY,
  STRIPE_SECRET_KEY: raw.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: raw.STRIPE_WEBHOOK_SECRET,
  STRIPE_CONFIGURED: Boolean(raw.STRIPE_SECRET_KEY),
  STRIPE_WEBHOOK_CONFIGURED: Boolean(raw.STRIPE_WEBHOOK_SECRET),
  STRIPE_BDT_PER_USD: raw.STRIPE_BDT_PER_USD,
  ADMIN_NAME: raw.ADMIN_NAME,
  ADMIN_EMAIL: raw.ADMIN_EMAIL,
  ADMIN_PASSWORD: raw.ADMIN_PASSWORD,
} as const;

export type Env = typeof env;
