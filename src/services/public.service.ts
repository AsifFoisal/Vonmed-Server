import {
  Appointment,
  ContactTicket,
  Department,
  PlatformStats,
  Testimonial,
  User,
  getPlatformStats,
} from "../models";
import { serializeContactTicket, serializeTestimonial } from "./serializers";
import { PUBLIC_DOCTOR_MATCH } from "./doctor.service";
import type { ContactTicketInput } from "../validators/public.validator";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Public landing-page statistics: static platform baselines merged with live
 * database counts.
 */
export async function getPublicStats() {
  const [platform, totalDoctors, totalPatients, completedAppointments, doctorLocations, departmentsCount] =
    await Promise.all([
      getPlatformStats(),
      User.countDocuments(PUBLIC_DOCTOR_MATCH),
      User.countDocuments({ role: "user", isSuspended: false }),
      Appointment.countDocuments({ status: "completed" }),
      User.distinct("location", PUBLIC_DOCTOR_MATCH),
      Department.countDocuments({ isActive: true }),
    ]);

  const cities = new Set(
    doctorLocations
      .map((value) => String(value ?? "").trim().toLowerCase())
      .filter(Boolean)
  ).size;

  return {
    totalDoctors,
    totalPatients,
    consultationsCompleted:
      completedAppointments + (Number(platform.baseConsultations) || 0),
    satisfactionRate: Number(platform.baseSatisfaction) || 0,
    cities,
    departmentsCount,
  };
}

/** Ensure the PlatformStats singleton exists (used by seed and health checks). */
export async function ensurePlatformStats() {
  await PlatformStats.findOneAndUpdate(
    { key: "platform" },
    { $setOnInsert: { key: "platform" } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

/** Featured testimonials for the home page (default 8). */
export async function listFeaturedTestimonials(limit: number) {
  const testimonials = await Testimonial.find({ isFeatured: true })
    .sort({ createdAt: 1, _id: 1 })
    .limit(limit)
    .lean();
  return testimonials.map((item) =>
    serializeTestimonial(item as unknown as Record<string, any>)
  );
}

/** Persist a public contact submission and return its safe representation. */
export async function createContactTicket(input: ContactTicketInput) {
  const ticket = await ContactTicket.create({
    name: input.name,
    email: input.email,
    ...(input.phone ? { phone: input.phone } : {}),
    subject: input.subject,
    message: input.message,
    status: "new",
  });
  return serializeContactTicket(ticket as unknown as Record<string, any>);
}
