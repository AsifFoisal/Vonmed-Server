import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env";
import { createDefaultDoctorProfile, User, type UserDocument } from "../models/User";
import { MESSAGES, type RegisterableRole } from "../types/domain";
import { ApiError } from "../utils/ApiError";
import { isDuplicateKeyError } from "../middlewares/sanitize";
import {
  serializeAuthUser,
} from "./serializers";
import { signAuthToken } from "./token.service";
import type { GoogleAuthInput, LoginInput, RegisterInput } from "../validators/auth.validator";

export interface AuthResult {
  token: string;
  user: Record<string, unknown>;
}

async function populateUser(user: UserDocument): Promise<UserDocument> {
  if (user.role === "operator") {
    await user.populate("doctorProfile.department");
  }
  return user;
}

export async function registerUser(input: RegisterInput): Promise<AuthResult> {
  const email = input.email.toLowerCase();
  const existing = await User.exists({ email });
  if (existing) {
    throw ApiError.conflict("An account with this email already exists.");
  }

  const user = new User({
    name: input.name,
    email,
    password: input.password,
    role: input.role,
    provider: "credentials",
    ...(input.image ? { image: input.image } : {}),
    ...(input.role === "operator" ? { doctorProfile: createDefaultDoctorProfile() } : {}),
  });

  try {
    await user.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict("An account with this email already exists.");
    }
    throw error;
  }

  await populateUser(user);
  return { token: signAuthToken(user), user: serializeAuthUser(user) };
}

export async function loginUser(input: LoginInput): Promise<AuthResult> {
  const user = await User.findOne({ email: input.email.toLowerCase() }).select("+password");
  if (!user || !user.password) {
    throw new ApiError(401, MESSAGES.INVALID_CREDENTIALS);
  }

  const passwordMatches = await user.comparePassword(input.password);
  if (!passwordMatches) {
    throw new ApiError(401, MESSAGES.INVALID_CREDENTIALS);
  }

  if (user.isSuspended) {
    throw new ApiError(403, MESSAGES.SUSPENDED);
  }

  await populateUser(user);
  return { token: signAuthToken(user), user: serializeAuthUser(user) };
}

let googleClient: OAuth2Client | null = null;
function getGoogleClient(): OAuth2Client {
  if (!googleClient) {
    googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);
  }
  return googleClient;
}

export async function googleAuthUser(input: GoogleAuthInput): Promise<AuthResult> {
  let payload: { email?: string; email_verified?: boolean; name?: string; picture?: string; sub?: string } | undefined;

  try {
    const ticket = await getGoogleClient().verifyIdToken({
      idToken: input.credential,
      audience: env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch {
    throw ApiError.unauthorized("Google sign-in could not be verified. Please try again.");
  }

  if (!payload?.email || payload.email_verified !== true || !payload.sub) {
    throw ApiError.unauthorized("Google sign-in could not be verified. Please try again.");
  }

  const email = payload.email.toLowerCase();
  let user = await User.findOne({ email });

  if (user) {
    if (user.isSuspended) {
      throw new ApiError(403, MESSAGES.SUSPENDED);
    }
    if (!user.googleId) {
      user.googleId = payload.sub;
      await user.save();
    }
  } else {
    const requestedRole: RegisterableRole = input.role ?? "user";
    user = new User({
      name: payload.name?.trim() || email.split("@")[0] || "Vonmed User",
      email,
      provider: "google",
      googleId: payload.sub,
      image: payload.picture ?? "",
      role: requestedRole,
      ...(requestedRole === "operator" ? { doctorProfile: createDefaultDoctorProfile() } : {}),
    });
    try {
      await user.save();
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        // Concurrent first sign-in created the account — load it instead.
        const existing = await User.findOne({ email });
        if (!existing) throw error;
        if (existing.isSuspended) throw new ApiError(403, MESSAGES.SUSPENDED);
        user = existing;
      } else {
        throw error;
      }
    }
  }

  await populateUser(user);
  return { token: signAuthToken(user), user: serializeAuthUser(user) };
}

export async function getMe(userId: string): Promise<Record<string, unknown>> {
  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.unauthorized("Your account could not be found. Please sign in again.");
  }
  await populateUser(user);
  return serializeAuthUser(user);
}
