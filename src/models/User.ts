import bcrypt from "bcryptjs";
import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";
import {
  AUTH_PROVIDERS,
  EMAIL_REGEX,
  PASSWORD_MESSAGE,
  PASSWORD_REGEX,
  ROLES,
  VERIFICATION_STATUSES,
  type AuthProvider,
  type Role,
  type VerificationStatus,
} from "../types/domain";

export interface IDoctorProfile {
  department?: Types.ObjectId | null;
  licenseNumber?: string;
  licenseDocumentUrl?: string;
  clinicName?: string;
  experienceYears?: number;
  fee?: number;
  conditionsTreated: string[];
  verificationStatus: VerificationStatus;
  verificationFeedback?: string;
  verifiedBadge: boolean;
  ratingAvg: number;
  ratingCount: number;
}

export interface IUser {
  name: string;
  email: string;
  /** bcrypt hash — never selected by default, never serialized. */
  password?: string;
  role: Role;
  image: string;
  phone?: string;
  bio?: string;
  location?: string;
  provider: AuthProvider;
  googleId?: string;
  isSuspended: boolean;
  doctorProfile?: IDoctorProfile;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUserMethods {
  comparePassword(candidate: string): Promise<boolean>;
}

type UserModel = Model<IUser, Record<string, never>, IUserMethods>;

export type UserDocument = HydratedDocument<IUser, IUserMethods>;

export const BCRYPT_ROUNDS = 12;

/** Complete default doctorProfile used whenever an account becomes an operator. */
export function createDefaultDoctorProfile(
  overrides: Partial<IDoctorProfile> = {}
): IDoctorProfile {
  return {
    department: null,
    licenseNumber: "",
    licenseDocumentUrl: "",
    clinicName: "",
    experienceYears: 0,
    fee: 0,
    conditionsTreated: [],
    verificationStatus: "pending",
    verificationFeedback: "",
    verifiedBadge: false,
    ratingAvg: 0,
    ratingCount: 0,
    ...overrides,
  };
}

const doctorProfileSchema = new Schema<IDoctorProfile>(
  {
    department: {
      type: Schema.Types.ObjectId,
      ref: "Department",
      default: null,
    },
    licenseNumber: { type: String, trim: true, maxlength: 60, default: "" },
    licenseDocumentUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    clinicName: { type: String, trim: true, maxlength: 160, default: "" },
    experienceYears: { type: Number, min: 0, max: 70, default: 0 },
    fee: { type: Number, min: 0, max: 1_000_000, default: 0 },
    conditionsTreated: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: [],
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: "pending",
    },
    verificationFeedback: { type: String, trim: true, maxlength: 500, default: "" },
    verifiedBadge: { type: Boolean, default: false },
    ratingAvg: { type: Number, min: 0, max: 5, default: 0 },
    ratingCount: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const userSchema = new Schema<IUser, UserModel, IUserMethods>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, "Please provide a valid email address."],
    },
    password: { type: String, select: false },
    role: { type: String, enum: ROLES, default: "user", index: true },
    image: { type: String, trim: true, maxlength: 2048, default: "" },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    bio: { type: String, trim: true, maxlength: 300, default: "" },
    location: { type: String, trim: true, maxlength: 120, default: "" },
    provider: { type: String, enum: AUTH_PROVIDERS, default: "credentials" },
    googleId: { type: String, trim: true },
    isSuspended: { type: Boolean, default: false },
    doctorProfile: { type: doctorProfileSchema, default: undefined },
  },
  { timestamps: true }
);

userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ role: 1, isSuspended: 1, "doctorProfile.verificationStatus": 1 });
userSchema.index({ "doctorProfile.department": 1 });

/** Defense-in-depth password policy check on plaintext writes (seed, services). */
userSchema.pre("validate", function enforcePasswordPolicy(next) {
  if (
    this.isModified("password") &&
    typeof this.password === "string" &&
    !PASSWORD_REGEX.test(this.password)
  ) {
    this.invalidate("password", PASSWORD_MESSAGE);
  }
  next();
});

userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password") || !this.password) return;
  this.password = await bcrypt.hash(this.password, BCRYPT_ROUNDS);
});

userSchema.methods.comparePassword = async function comparePassword(
  candidate: string
): Promise<boolean> {
  if (!this.password) return false;
  return bcrypt.compare(candidate, this.password);
};

export const User = mongoose.model<IUser, UserModel>("User", userSchema);
