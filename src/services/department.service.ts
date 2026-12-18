import { Department, User } from "../models";
import { serializeDepartment } from "./serializers";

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
