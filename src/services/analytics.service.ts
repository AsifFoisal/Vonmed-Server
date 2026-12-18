import { Appointment, Payment, Review } from "../models";
import { toObjectId } from "../utils/ids";
import { serializePayment } from "./serializers";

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
