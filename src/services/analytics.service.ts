import { env } from "../config/env";
import {
  Appointment,
  Payment,
  Review,
  User,
} from "../models";
import { toObjectId } from "../utils/ids";
import { serializePayment } from "./serializers";
import { getStripeRevenueSummary } from "./stripe.service";

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeanRecord = Record<string, any>;

export interface OperatorAnalyticsSummary {
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  totalRevenue: number;
  avgRating: number;
  ratingCount: number;
}

export interface OperatorMonthlyPoint {
  month: string;
  appointments: number;
  revenue: number;
}

export interface OperatorAnalyticsResult {
  summary: OperatorAnalyticsSummary;
  monthly: OperatorMonthlyPoint[];
  recentPayments: LeanRecord[];
}

interface AppointmentSummaryRow {
  totalAppointments?: number;
  completedAppointments?: number;
  cancelledAppointments?: number;
  totalRevenue?: number;
}

interface MonthlyRow {
  month?: string;
  appointments?: number;
  revenue?: number;
}

interface RatingRow {
  avgRating?: number;
  ratingCount?: number;
}

function safeNumber(value: unknown): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

/**
 * Operator practice analytics (Challenge 1).
 *
 * Everything is scoped to the authenticated doctor and computed with MongoDB
 * aggregation pipelines (`$match`, `$group`, `$project`, `$dateFromString`):
 * - summary counts + completed paid revenue from Appointment
 * - monthly completed volume/revenue keyed as `YYYY-MM`
 * - live rating aggregates from Review
 * - latest 5 paid payments with appointment/doctor summary
 */
export async function getOperatorAnalytics(
  doctorId: string
): Promise<OperatorAnalyticsResult> {
  const doctorObjectId = toObjectId(doctorId);

  const [summaryRows, monthlyRows, ratingRows, recentPayments] = await Promise.all([
    Appointment.aggregate<AppointmentSummaryRow>([
      { $match: { doctorId: doctorObjectId } },
      {
        $group: {
          _id: null,
          totalAppointments: { $sum: 1 },
          completedAppointments: {
            $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
          },
          cancelledAppointments: {
            $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] },
          },
          totalRevenue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "completed"] },
                    { $eq: ["$paymentStatus", "paid"] },
                  ],
                },
                "$fee",
                0,
              ],
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          totalAppointments: 1,
          completedAppointments: 1,
          cancelledAppointments: 1,
          totalRevenue: 1,
        },
      },
    ]),
    Appointment.aggregate<MonthlyRow>([
      { $match: { doctorId: doctorObjectId, status: "completed" } },
      {
        $project: {
          month: {
            $dateToString: {
              format: "%Y-%m",
              date: { $dateFromString: { dateString: "$date" } },
            },
          },
          revenue: {
            $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$fee", 0],
          },
        },
      },
      {
        $group: {
          _id: "$month",
          appointments: { $sum: 1 },
          revenue: { $sum: "$revenue" },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          month: "$_id",
          appointments: 1,
          revenue: 1,
        },
      },
    ]),
    Review.aggregate<RatingRow>([
      { $match: { doctorId: doctorObjectId } },
      {
        $group: {
          _id: "$doctorId",
          avgRating: { $avg: "$rating" },
          ratingCount: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          avgRating: 1,
          ratingCount: 1,
        },
      },
    ]),
    Payment.find({ doctorId: doctorObjectId, status: "paid" })
      .sort({ paidAt: -1, createdAt: -1, _id: -1 })
      .limit(5)
      .populate({
        path: "appointmentId",
        select: "date startTime mode doctorId",
        populate: { path: "doctorId", select: "name" },
      })
      .lean(),
  ]);

  const summaryRow = summaryRows[0] ?? {};
  const ratingRow = ratingRows[0] ?? {};
  const ratingCount = Math.round(safeNumber(ratingRow.ratingCount));
  const avgRating =
    ratingCount > 0
      ? Math.round(safeNumber(ratingRow.avgRating) * 100) / 100
      : 0;

  const summary: OperatorAnalyticsSummary = {
    totalAppointments: Math.round(safeNumber(summaryRow.totalAppointments)),
    completedAppointments: Math.round(
      safeNumber(summaryRow.completedAppointments)
    ),
    cancelledAppointments: Math.round(
      safeNumber(summaryRow.cancelledAppointments)
    ),
    totalRevenue: Math.round(safeNumber(summaryRow.totalRevenue)),
    avgRating,
    ratingCount,
  };

  const monthly: OperatorMonthlyPoint[] = monthlyRows.map((row) => ({
    month: String(row.month ?? ""),
    appointments: Math.round(safeNumber(row.appointments)),
    revenue: Math.round(safeNumber(row.revenue)),
  }));

  return {
    summary,
    monthly,
    recentPayments: recentPayments.map((payment) =>
      serializePayment(payment as unknown as LeanRecord)
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* Admin platform analytics                                                   */
/* -------------------------------------------------------------------------- */

export interface AdminAnalyticsSummary {
  totalRevenue: number;
  totalUsers: number;
  totalPatients: number;
  totalDoctors: number;
  pendingVerifications: number;
  activeAppointments: number;
}

export interface AdminRevenuePoint {
  month: string;
  revenue: number;
}

export interface AdminTopDepartment {
  name: string;
  appointments: number;
  revenue: number;
}

export interface AdminRoleBreakdownPoint {
  role: string;
  count: number;
}

export interface AdminAnalyticsResult {
  summary: AdminAnalyticsSummary;
  revenueByMonth: AdminRevenuePoint[];
  topDepartments: AdminTopDepartment[];
  roleBreakdown: AdminRoleBreakdownPoint[];
}

interface RevenueRow {
  totalRevenue?: number;
}

interface UserStatsRow {
  totalUsers?: number;
  totalPatients?: number;
  totalDoctors?: number;
  pendingVerifications?: number;
}

interface ActiveAppointmentsRow {
  activeAppointments?: number;
}

interface RevenueMonthRow {
  month?: string;
  revenue?: number;
}

interface DepartmentRow {
  name?: string;
  appointments?: number;
  revenue?: number;
}

interface RoleRow {
  role?: string;
  count?: number;
}

interface AdminRevenueSnapshot {
  totalRevenue: number;
  revenueByMonth: AdminRevenuePoint[];
}

/** Revenue from paid Payment records — fallback when Stripe is unavailable. */
async function getDatabaseAdminRevenue(): Promise<AdminRevenueSnapshot> {
  const [revenueRows, revenueMonthRows] = await Promise.all([
    Payment.aggregate<RevenueRow>([
      { $match: { status: "paid" } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$amount" },
        },
      },
      { $project: { _id: 0, totalRevenue: 1 } },
    ]),
    Payment.aggregate<RevenueMonthRow>([
      { $match: { status: "paid" } },
      {
        $project: {
          month: {
            $dateToString: {
              format: "%Y-%m",
              date: { $ifNull: ["$paidAt", "$createdAt"] },
            },
          },
          amount: 1,
        },
      },
      {
        $group: {
          _id: "$month",
          revenue: { $sum: "$amount" },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", revenue: 1 } },
    ]),
  ]);

  const revenueRow = revenueRows[0] ?? {};
  return {
    totalRevenue: Math.round(safeNumber(revenueRow.totalRevenue)),
    revenueByMonth: revenueMonthRows.map((row) => ({
      month: String(row.month ?? ""),
      revenue: Math.round(safeNumber(row.revenue)),
    })),
  };
}

/**
 * Admin dashboard revenue comes from the connected Stripe account so the
 * displayed totals match the exact amount collected through Stripe (USD
 * charges net of refunds, converted to BDT at STRIPE_BDT_PER_USD). The
 * Payment ledger is only a fallback for automated tests or environments
 * where Stripe is not configured / temporarily unreachable.
 */
async function getAdminRevenue(): Promise<AdminRevenueSnapshot> {
  if (env.STRIPE_CONFIGURED && !env.IS_TEST) {
    try {
      const stripeRevenue = await getStripeRevenueSummary();
      return {
        totalRevenue: stripeRevenue.totalRevenue,
        revenueByMonth: stripeRevenue.revenueByMonth,
      };
    } catch (error) {
      console.error(
        "[analytics] Stripe revenue unavailable; using Payment ledger fallback:",
        error instanceof Error ? error.message : error
      );
    }
  }
  return getDatabaseAdminRevenue();
}

/**
 * Platform-wide admin analytics.
 *
 * Aggregation pipelines (`$match`, `$group`, `$project`, `$lookup`) compute:
 * - summary KPIs across users and appointments (approved doctors and
 *   confirmed/in-progress active appointments)
 * - total revenue and revenue by month from live Stripe charges when Stripe
 *   is configured (paid Payment records as the fallback/test source)
 * - top departments by grouping completed appointments per doctor, joining
 *   appointment → doctor → department and regrouping by department
 * - role breakdown across user accounts
 */
export async function getAdminAnalytics(): Promise<AdminAnalyticsResult> {
  const [revenue, userRows, activeRows, departmentRows, roleRows] =
    await Promise.all([
      getAdminRevenue(),
      User.aggregate<UserStatsRow>([
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            totalPatients: {
              $sum: { $cond: [{ $eq: ["$role", "user"] }, 1, 0] },
            },
            totalDoctors: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$role", "operator"] },
                      {
                        $eq: [
                          "$doctorProfile.verificationStatus",
                          "approved",
                        ],
                      },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            pendingVerifications: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$role", "operator"] },
                      { $eq: ["$doctorProfile.verificationStatus", "pending"] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
        {
          $project: {
            _id: 0,
            totalUsers: 1,
            totalPatients: 1,
            totalDoctors: 1,
            pendingVerifications: 1,
          },
        },
      ]),
      Appointment.aggregate<ActiveAppointmentsRow>([
        { $match: { status: { $in: ["confirmed", "in-progress"] } } },
        { $group: { _id: null, activeAppointments: { $sum: 1 } } },
        { $project: { _id: 0, activeAppointments: 1 } },
      ]),
      Appointment.aggregate<DepartmentRow>([
        { $match: { status: "completed" } },
        {
          $group: {
            _id: "$doctorId",
            appointments: { $sum: 1 },
            revenue: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$fee", 0],
              },
            },
          },
        },
        {
          $lookup: {
            from: "users",
            localField: "_id",
            foreignField: "_id",
            as: "doctor",
          },
        },
        { $unwind: "$doctor" },
        {
          $lookup: {
            from: "departments",
            localField: "doctor.doctorProfile.department",
            foreignField: "_id",
            as: "department",
          },
        },
        { $unwind: "$department" },
        {
          $group: {
            _id: "$department._id",
            name: { $first: "$department.name" },
            appointments: { $sum: "$appointments" },
            revenue: { $sum: "$revenue" },
          },
        },
        { $sort: { appointments: -1, revenue: -1, name: 1 } },
        { $limit: 6 },
        { $project: { _id: 0, name: 1, appointments: 1, revenue: 1 } },
      ]),
      User.aggregate<RoleRow>([
        {
          $group: {
            _id: "$role",
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, role: "$_id", count: 1 } },
        { $sort: { count: -1, role: 1 } },
      ]),
    ]);

  const userRow = userRows[0] ?? {};
  const activeRow = activeRows[0] ?? {};

  return {
    summary: {
      totalRevenue: revenue.totalRevenue,
      totalUsers: Math.round(safeNumber(userRow.totalUsers)),
      totalPatients: Math.round(safeNumber(userRow.totalPatients)),
      totalDoctors: Math.round(safeNumber(userRow.totalDoctors)),
      pendingVerifications: Math.round(
        safeNumber(userRow.pendingVerifications)
      ),
      activeAppointments: Math.round(safeNumber(activeRow.activeAppointments)),
    },
    revenueByMonth: revenue.revenueByMonth,
    topDepartments: departmentRows.map((row) => ({
      name: String(row.name ?? ""),
      appointments: Math.round(safeNumber(row.appointments)),
      revenue: Math.round(safeNumber(row.revenue)),
    })),
    roleBreakdown: roleRows.map((row) => ({
      role: String(row.role ?? ""),
      count: Math.round(safeNumber(row.count)),
    })),
  };
}
