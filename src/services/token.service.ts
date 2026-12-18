import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import type { JwtPayload } from "../types/auth";
import type { IUser } from "../models/User";

/** Sign the standard Vonmed JWT (`{id, role, name, email}`, HS256, JWT_EXPIRES_IN). */
export function signAuthToken(
  user: Pick<IUser, "role" | "name" | "email"> & { _id: unknown }
): string {
  const payload: JwtPayload = {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
  };
  return jwt.sign(payload, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyAuthToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as JwtPayload;
}
