export const ROLES = ["user", "operator", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const REGISTERABLE_ROLES = ["user", "operator"] as const;
export type RegisterableRole = (typeof REGISTERABLE_ROLES)[number];

export const AUTH_PROVIDERS = ["credentials", "google"] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export const VERIFICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const SLOT_MODES = ["in-person", "online"] as const;
export type SlotMode = (typeof SLOT_MODES)[number];

export const SLOT_STATUSES = ["open", "booked", "closed"] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];

export const APPOINTMENT_STATUSES = [
  "pending",
  "confirmed",
  "in-progress",
  "completed",
  "cancelled",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that hold a slot / represent a live booking. */
export const ACTIVE_APPOINTMENT_STATUSES: readonly AppointmentStatus[] = [
  "pending",
  "confirmed",
  "in-progress",
];

export const APPOINTMENT_PAYMENT_STATUSES = ["unpaid", "paid", "refunded"] as const;
export type AppointmentPaymentStatus = (typeof APPOINTMENT_PAYMENT_STATUSES)[number];

export const ATTENDANCE_VALUES = ["unmarked", "present", "absent"] as const;
export type Attendance = (typeof ATTENDANCE_VALUES)[number];

export const CANCELLED_BY_ROLES = ["user", "operator", "admin"] as const;
export type CancelledByRole = (typeof CANCELLED_BY_ROLES)[number];

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "cancelled",
  "refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** `sslcommerz` remains only for historical records created before Stripe. */
export const PAYMENT_PROVIDERS = ["stripe", "sslcommerz"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const CONTACT_TICKET_STATUSES = ["new", "resolved"] as const;
export type ContactTicketStatus = (typeof CONTACT_TICKET_STATUSES)[number];

export const URGENCY_LEVELS = ["low", "medium", "high"] as const;
export type Urgency = (typeof URGENCY_LEVELS)[number];

/** Shared password policy used on every password write. */
export const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z]).{6,}$/;
export const PASSWORD_MESSAGE =
  "Password must be at least 6 characters and include at least one uppercase and one lowercase letter.";

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_STRING_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Exact user-facing copy mandated by the Vonmed API contract. */
export const MESSAGES = {
  SUSPENDED: "Your account has been suspended. Please contact support.",
  FORBIDDEN_ROLE: "You do not have permission to access this resource.",
  INVALID_CREDENTIALS: "Invalid email or password",
  SLOT_ALREADY_BOOKED:
    "This time slot has already been booked. Please choose another slot.",
  SLOT_OVERLAP: "You already have a consultation slot overlapping this time.",
  DUPLICATE_REVIEW: "You have already reviewed this consultation.",
  AI_DISCLAIMER:
    "Vonmed AI provides general guidance only. It is not a diagnosis or a substitute for professional medical advice. In an emergency, call 999.",
} as const;

export const AI_DEPARTMENT_FALLBACK_SLUG = "general-medicine";
