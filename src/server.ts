import http from "node:http";
import app from "./app";
import { connectDB, disconnectDB } from "./config/db";
import { env } from "./config/env";

async function start(): Promise<void> {
  await connectDB();

  const server = http.createServer(app);
  server.listen(env.PORT, "0.0.0.0", () => {
    console.log(
      `[vonmed] API listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[vonmed] ${signal} received — shutting down gracefully.`);
    server.close(() => {
      void disconnectDB()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
    // Do not hang forever on keep-alive connections.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown startup error";
  // Env validation messages only contain variable names, never values.
  if (message.startsWith("Invalid environment configuration")) {
    console.error(`[vonmed] ${message}`);
  } else {
    console.error(
      `[vonmed] Failed to start: ${error instanceof Error ? error.name : "Error"}. ` +
        "Check that MONGODB_URI is reachable and environment variables are valid."
    );
  }
  process.exit(1);
});
