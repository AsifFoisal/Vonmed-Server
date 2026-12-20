import path from "node:path";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { ensureDbConnection } from "./middlewares/ensureDb";
import { errorHandler } from "./middlewares/errorHandler";
import { notFound } from "./middlewares/notFound";
import { globalRateLimiter } from "./middlewares/rateLimits";
import { sanitizeRequest } from "./middlewares/sanitize";
import adminRoutes from "./routes/admin.routes";
import aiRoutes from "./routes/ai.routes";
import analyticsRoutes from "./routes/analytics.routes";
import appointmentRoutes from "./routes/appointment.routes";
import authRoutes from "./routes/auth.routes";
import departmentRoutes from "./routes/department.routes";
import doctorRoutes from "./routes/doctor.routes";
import paymentRoutes from "./routes/payment.routes";
import { paymentWebhook } from "./controllers/payment.controller";
import publicRoutes from "./routes/public.routes";
import reviewRoutes from "./routes/review.routes";
import savedDoctorRoutes from "./routes/savedDoctor.routes";
import slotRoutes from "./routes/slot.routes";
import uploadRoutes from "./routes/upload.routes";
import userRoutes from "./routes/user.routes";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  // Render / reverse proxies terminate TLS; trust one hop for client IPs.
  app.set("trust proxy", 1);

  app.use(helmet());

  const allowedOrigins = new Set(env.frontendOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin / server-to-server / curl requests have no Origin header.
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        // Disallowed origins receive no CORS headers (browser blocks the read).
        callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  if (!env.IS_TEST) {
    app.use(morgan(env.IS_PRODUCTION ? "combined" : "dev"));
  }

  // Stripe webhooks need the raw request bytes for signature verification, so
  // this route is mounted before the JSON parser and the global rate limiter.
  app.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json", limit: "1mb" }),
    ensureDbConnection,
    paymentWebhook
  );

  // 1 MB JSON bodies.
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use(sanitizeRequest);

  // Bundled demo licence documents referenced by seeded doctor profiles.
  // Served outside /api so they do not consume the API rate limit.
  app.use(
    "/licenses",
    express.static(path.resolve(__dirname, "..", "public", "licenses"), {
      index: false,
      fallthrough: true,
      setHeaders(res) {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      },
    })
  );

  // Health check stays outside the global rate limiter and database check so
  // uptime probes never consume the per-IP API quota or depend on MongoDB.
  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      success: true,
      data: { status: "ok", uptime: process.uptime() },
    });
  });

  app.use("/api", globalRateLimiter);
  // On serverless hosts (Vercel) the app itself is the entrypoint and there is
  // no boot step calling connectDB(), so connect lazily before API routes run.
  app.use("/api", ensureDbConnection);

  app.use("/api/auth", authRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/departments", departmentRoutes);
  app.use("/api/doctors", doctorRoutes);
  app.use("/api/slots", slotRoutes);
  app.use("/api/appointments", appointmentRoutes);
  app.use("/api/reviews", reviewRoutes);
  app.use("/api/saved-doctors", savedDoctorRoutes);
  app.use("/api/payments", paymentRoutes);
  app.use("/api/uploads", uploadRoutes);
  app.use("/api/analytics", analyticsRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api", publicRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
