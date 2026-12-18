import { Department, User, createDefaultDoctorProfile } from "../models";
import { ApiError } from "../utils/ApiError";
import { isValidObjectId } from "../utils/ids";
import { serializeAuthUser } from "./serializers";
import type {
  ChangePasswordInput,
  UpdateProfileInput,
} from "../validators/user.validator";
import type { AuthUserDocument } from "../utils/authUser";

function normalizeString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

async function populateDepartment(user: AuthUserDocument): Promise<void> {
  if (user.role === "operator") {
    await user.populate("doctorProfile.department");
  }
}

/**
 * Update personal details and — for operators only — professional credentials.
 * Changing licenseNumber, licenseDocumentUrl or department resets verification
 * to pending and removes the verified badge.
 */
export async function updateMyProfile(
  user: AuthUserDocument,
  input: UpdateProfileInput
): Promise<Record<string, unknown>> {
  if (input.name !== undefined) user.name = input.name;
  if (input.phone !== undefined) user.phone = input.phone;
  if (input.bio !== undefined) user.bio = input.bio;
  if (input.location !== undefined) user.location = input.location;
  if (input.image !== undefined) user.image = input.image;

  if (input.doctorProfile !== undefined) {
    if (user.role !== "operator") {
      throw ApiError.forbidden("Only doctor accounts can update professional credentials.");
    }

    const updates = input.doctorProfile;
    if (!user.doctorProfile) {
      user.doctorProfile = createDefaultDoctorProfile();
    }
    const profile = user.doctorProfile;
    let credentialsChanged = false;

    if (updates.department !== undefined) {
      if (!isValidObjectId(updates.department)) {
        throw ApiError.badRequest("Selected department does not exist.", [
          { path: "doctorProfile.department", message: "Selected department does not exist." },
        ]);
      }
      const department = await Department.findById(updates.department).select("_id").lean();
      if (!department) {
        throw ApiError.badRequest("Selected department does not exist.", [
          { path: "doctorProfile.department", message: "Selected department does not exist." },
        ]);
      }
      const currentDepartmentId = profile.department ? String(profile.department) : "";
      if (currentDepartmentId !== String(department._id)) {
        profile.department = department._id;
        credentialsChanged = true;
      }
    }

    if (updates.licenseNumber !== undefined) {
      const next = normalizeString(updates.licenseNumber);
      if (normalizeString(profile.licenseNumber) !== next) {
        profile.licenseNumber = next;
        credentialsChanged = true;
      }
    }

    if (updates.licenseDocumentUrl !== undefined) {
      const next = normalizeString(updates.licenseDocumentUrl);
      if (normalizeString(profile.licenseDocumentUrl) !== next) {
        profile.licenseDocumentUrl = next;
        credentialsChanged = true;
      }
    }

    if (updates.clinicName !== undefined) {
      profile.clinicName = normalizeString(updates.clinicName);
    }

    if (updates.experienceYears !== undefined) {
      profile.experienceYears = updates.experienceYears;
    }

    if (updates.fee !== undefined) {
      profile.fee = updates.fee;
    }

    if (updates.conditionsTreated !== undefined) {
      const seen = new Set<string>();
      const cleaned: string[] = [];
      for (const raw of updates.conditionsTreated) {
        const value = raw.trim();
        if (!value) continue;
        const key = value.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        cleaned.push(value);
      }
      profile.conditionsTreated = cleaned;
    }

    if (credentialsChanged) {
      profile.verificationStatus = "pending";
      profile.verifiedBadge = false;
      profile.verificationFeedback = "";
    }

    user.markModified("doctorProfile");
  }

  await user.save();
  await populateDepartment(user);
  return serializeAuthUser(user);
}

export async function changeMyPassword(
  user: AuthUserDocument,
  input: ChangePasswordInput
): Promise<{ message: string }> {
  const doc = await User.findById(user._id).select("+password");
  if (!doc) {
    throw ApiError.unauthorized("Your account could not be found. Please sign in again.");
  }
  if (!doc.password) {
    throw ApiError.badRequest(
      "This account uses Google sign-in and does not have a password to change.",
      [
        {
          path: "currentPassword",
          message: "This account uses Google sign-in and does not have a password.",
        },
      ]
    );
  }

  const matches = await doc.comparePassword(input.currentPassword);
  if (!matches) {
    throw ApiError.badRequest("Current password is incorrect.", [
      { path: "currentPassword", message: "Current password is incorrect." },
    ]);
  }

  doc.password = input.newPassword;
  await doc.save();

  return { message: "Password updated successfully." };
}
