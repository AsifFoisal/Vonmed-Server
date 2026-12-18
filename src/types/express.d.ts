import type { HydratedDocument } from "mongoose";
import type { IUser } from "../models/User";

declare global {
  namespace Express {
    interface Request {
      /** Attached by the `auth` middleware after JWT verification + DB lookup. */
      user?: HydratedDocument<IUser>;
    }
  }
}

export {};
