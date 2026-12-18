import { Department, User } from "../models";
import { ApiError } from "../utils/ApiError";
import { slugify } from "../utils/ids";
import type {
  CreateDepartmentInput,
  UpdateDepartmentInput,
} from "../validators/admin.validator";
import { serializeDepartment } from "./serializers";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanRecord = Record<string, any>;

interface DepartmentCountRow {
  _id: unknown;
  count: number;
}

/**
 * Public department directory. Unauthenticated callers (and non-admin users)
 * only receive active departments; an authenticated admin receives every
 * department, including hidden (`isActive: false`) ones, so the admin
 * dashboard can list and re-enable them. `doctorCount` always counts approved,
 * non-suspended doctors assigned to the department.
 */
export async function listDepartments(includeInactive: boolean) {
  const filter: Record<string, unknown> = includeInactive ? {} : { isActive: true };

  const [departments, counts] = await Promise.all([
    Department.find(filter).sort({ createdAt: 1, _id: 1 }).lean(),
    User.aggregate<DepartmentCountRow>([
      {
        $match: {
          role: "operator",
          isSuspended: false,
          "doctorProfile.verificationStatus": "approved",
          "doctorProfile.department": { $ne: null },
        },
      },
      { $group: { _id: "$doctorProfile.department", count: { $sum: 1 } } },
    ]),
  ]);

  const countByDepartment = new Map<string, number>();
  for (const row of counts) {
    countByDepartment.set(String(row._id), Number(row.count) || 0);
  }

  return departments.map((department) =>
    serializeDepartment(
      department as unknown as Record<string, any>,
      countByDepartment.get(String(department._id)) ?? 0
    )
  );
}

/** Approved, non-suspended doctors assigned to one department. */
async function countApprovedDoctorsInDepartment(
  departmentId: string
): Promise<number> {
  return User.countDocuments({
    role: "operator",
    isSuspended: false,
    "doctorProfile.verificationStatus": "approved",
    "doctorProfile.department": departmentId,
  });
}

/**
 * Create a department. When `slug` is omitted the slug is derived from the
 * name. Unique-index collisions on name/slug bubble up to the centralized
 * duplicate-key handler as friendly 409 responses.
 */
export async function createDepartment(input: CreateDepartmentInput) {
  const slug =
    input.slug && input.slug.trim().length > 0
      ? input.slug.trim().toLowerCase()
      : slugify(input.name);

  if (!slug) {
    throw ApiError.badRequest(
      "Please provide a valid department slug.",
      [{ path: "slug", message: "Please provide a valid department slug." }]
    );
  }

  const department = await Department.create({
    name: input.name.trim(),
    slug,
    icon: input.icon.trim(),
    description: input.description.trim(),
    isActive: input.isActive ?? true,
  });

  return serializeDepartment(
    department.toObject() as unknown as LeanRecord,
    0
  );
}

/** Update an existing department (partial). */
export async function updateDepartment(
  departmentId: string,
  input: UpdateDepartmentInput
) {
  const update: Record<string, unknown> = {};
  if (input.name !== undefined) update.name = input.name.trim();
  if (input.slug !== undefined) update.slug = input.slug.trim().toLowerCase();
  if (input.icon !== undefined) update.icon = input.icon.trim();
  if (input.description !== undefined) {
    update.description = input.description.trim();
  }
  if (input.isActive !== undefined) update.isActive = input.isActive;

  if (Object.keys(update).length === 0) {
    throw ApiError.badRequest("Provide at least one field to update.");
  }

  const department = await Department.findByIdAndUpdate(
    departmentId,
    { $set: update },
    { new: true, runValidators: true }
  ).lean();

  if (!department) {
    throw ApiError.notFound("Department not found.");
  }

  const doctorCount = await countApprovedDoctorsInDepartment(departmentId);
  return serializeDepartment(
    department as unknown as LeanRecord,
    doctorCount
  );
}

/** Soft-delete a department by marking it inactive (keeps historical refs). */
export async function deactivateDepartment(departmentId: string) {
  const department = await Department.findByIdAndUpdate(
    departmentId,
    { $set: { isActive: false } },
    { new: true }
  ).lean();

  if (!department) {
    throw ApiError.notFound("Department not found.");
  }

  const doctorCount = await countApprovedDoctorsInDepartment(departmentId);
  return serializeDepartment(
    department as unknown as LeanRecord,
    doctorCount
  );
}
