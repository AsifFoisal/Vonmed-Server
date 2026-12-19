import type { NextFunction, Request, Response } from "express";
import { connectDB } from "../config/db";
import { env } from "../config/env";

/**
 * Guarantees a MongoDB connection before API handlers run.
 *
 * Long-running hosts (local dev, Render) connect once in `server.ts` before
 * listening. Serverless hosts such as Vercel invoke the Express app directly,
 * so the connection is established lazily per function instance and reused
 * across requests by Fluid compute.
 */
export async function ensureDbConnection(
  _req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  // Tests boot the app without a database; validation-only routes must still work.
  if (env.IS_TEST) {
    next();
    return;
  }

  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
}
