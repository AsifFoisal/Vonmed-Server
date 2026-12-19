import mongoose, { type ClientSession } from "mongoose";
import { env } from "./env";

let cachedTransactionSupport: Promise<boolean> | null = null;
let connectionPromise: Promise<typeof mongoose> | null = null;

// A dropped connection should trigger a fresh connect on the next request
// instead of reusing a stale promise.
mongoose.connection.on("disconnected", () => {
  connectionPromise = null;
});

/**
 * Connect to MongoDB. Fails fast if the database is unreachable.
 * Concurrent callers (e.g. parallel requests on one serverless instance)
 * share a single in-flight connection attempt.
 */
export async function connectDB(uri: string = env.MONGODB_URI): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;

  if (!connectionPromise) {
    mongoose.set("strictQuery", true);
    connectionPromise = mongoose
      .connect(uri, {
        serverSelectionTimeoutMS: 15_000,
        maxPoolSize: 10,
      })
      .catch((error: unknown) => {
        // Allow the next request to retry after a failed connection attempt.
        connectionPromise = null;
        throw error;
      });
  }

  return connectionPromise;
}

export async function disconnectDB(): Promise<void> {
  connectionPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  cachedTransactionSupport = null;
}

/**
 * Multi-document transactions require a MongoDB replica set or sharded cluster
 * (for example MongoDB Atlas). Detect deployment support once per process.
 */
export function supportsTransactions(): Promise<boolean> {
  if (!cachedTransactionSupport) {
    cachedTransactionSupport = (async () => {
      if (mongoose.connection.readyState !== 1) return false;
      try {
        const client = mongoose.connection.getClient();
        const hello = (await client.db("admin").admin().command({ hello: 1 })) as {
          setName?: string;
          msg?: string;
        };
        return Boolean(hello.setName) || hello.msg === "isdbgrid";
      } catch {
        return false;
      }
    })();
  }
  return cachedTransactionSupport;
}

/**
 * Run a unit of work inside a transaction when the MongoDB deployment supports
 * it (Atlas / replica set). On standalone MongoDB — including simple local
 * `mongod` instances — the callback runs without a session and callers must
 * provide their own compensation/revert logic (see appointment booking).
 */
export async function runInTransaction<T>(
  work: (session?: ClientSession) => Promise<T>
): Promise<T> {
  if (!(await supportsTransactions())) {
    return work(undefined);
  }

  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
