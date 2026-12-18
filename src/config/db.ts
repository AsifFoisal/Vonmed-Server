import mongoose, { type ClientSession } from "mongoose";
import { env } from "./env";

let cachedTransactionSupport: Promise<boolean> | null = null;

/** Connect to MongoDB. Fails fast if the database is unreachable. */
export async function connectDB(uri: string = env.MONGODB_URI): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;

  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 15_000,
    maxPoolSize: 10,
  });
  return mongoose;
}

export async function disconnectDB(): Promise<void> {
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
