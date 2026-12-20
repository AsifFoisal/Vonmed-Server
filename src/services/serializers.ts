import type {
  AppointmentStatus,
  Attendance,
  ContactTicketStatus,
  Role,
  SlotMode,
  SlotStatus,
  Urgency,
  VerificationStatus,
} from "../types/domain";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyRecord = Record<string, any>;

function str(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toIso(value: unknown): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function refId(value: any): string {
  if (!value) return "";
  if (typeof value === "object" && value._id) return String(value._id);
  return String(value);
}

/* -------------------------------------------------------------------------- */
/* Departments                                                                 */
/* -------------------------------------------------------------------------- */

export interface SerializedDepartment {
  _id: string;
  name: string;
  slug: string;
  icon: string;
  description: string;
  doctorCount?: number;
  isActive: boolean;
}

export function serializeDepartment(doc: AnyRecord, doctorCount?: number): SerializedDepartment {
  const result: SerializedDepartment = {
    _id: str(doc._id),
    name: str(doc.name),
    slug: str(doc.slug),
    icon: str(doc.icon),
    description: str(doc.description),
    isActive: doc.isActive !== false,
  };
  if (doctorCount !== undefined) result.doctorCount = doctorCount;
  return result;
}

/** Compact department reference embedded in doctor cards. */
export function serializeDepartmentRef(value: any): { _id: string; name: string; slug: string } {
  if (value && typeof value === "object" && (value.name !== undefined || value.slug !== undefined)) {
    return { _id: str(value._id), name: str(value.name), slug: str(value.slug) };
  }
  return { _id: refId(value), name: "", slug: "" };
}

/* -------------------------------------------------------------------------- */
/* Users                                                                       */
/* -------------------------------------------------------------------------- */

export interface SerializedDoctorCard {
  _id: string;
  name: string;
  image: string;
  department: { _id: string; name: string; slug: string };
  clinicName: string;
  location: string;
  fee: number;
  experienceYears: number;
  verifiedBadge: boolean;
  ratingAvg: number;
  ratingCount: number;
  conditionsTreated: string[];
  licenseNumber: string;
}

export function serializeDoctorCard(doc: AnyRecord): SerializedDoctorCard {
  const profile: AnyRecord = doc.doctorProfile ?? {};
  return {
    _id: str(doc._id),
    name: str(doc.name),
    image: str(doc.image),
    department: serializeDepartmentRef(profile.department),
    clinicName: str(profile.clinicName),
    location: str(doc.location),
    fee: num(profile.fee),
    experienceYears: num(profile.experienceYears),
    verifiedBadge: Boolean(profile.verifiedBadge),
    ratingAvg: num(profile.ratingAvg),
    ratingCount: num(profile.ratingCount),
    conditionsTreated: Array.isArray(profile.conditionsTreated)
      ? profile.conditionsTreated.map((item: unknown) => String(item))
      : [],
    licenseNumber: str(profile.licenseNumber),
  };
}

export function serializeDoctorDetail(doc: AnyRecord): AnyRecord {
  const status = (doc.doctorProfile?.verificationStatus ?? "pending") as VerificationStatus;
  return {
    ...serializeDoctorCard(doc),
    bio: str(doc.bio),
    verificationStatus: status,
    doctorProfile: {
      verificationStatus: status,
      ratingAvg: num(doc.doctorProfile?.ratingAvg),
      ratingCount: num(doc.doctorProfile?.ratingCount),
    },
  };
}

export function serializeAdminDoctor(doc: AnyRecord): AnyRecord {
  const profile: AnyRecord = doc.doctorProfile ?? {};
  return {
    ...serializeDoctorCard(doc),
    email: str(doc.email),
    phone: str(doc.phone),
    createdAt: toIso(doc.createdAt),
    isSuspended: Boolean(doc.isSuspended),
    doctorProfile: {
      verificationStatus: (profile.verificationStatus ?? "pending") as VerificationStatus,
      licenseDocumentUrl: str(profile.licenseDocumentUrl),
      licenseNumber: str(profile.licenseNumber),
      verificationFeedback: str(profile.verificationFeedback),
      department: serializeDepartmentRef(profile.department),
      verifiedBadge: Boolean(profile.verifiedBadge),
      fee: num(profile.fee),
      experienceYears: num(profile.experienceYears),
      clinicName: str(profile.clinicName),
    },
  };
}

export function serializeAuthUser(doc: AnyRecord): AnyRecord {
  const result: AnyRecord = {
    _id: str(doc._id),
    name: str(doc.name),
    email: str(doc.email),
    role: doc.role as Role,
    image: str(doc.image),
    phone: str(doc.phone),
    bio: str(doc.bio),
    location: str(doc.location),
    isSuspended: Boolean(doc.isSuspended),
    createdAt: toIso(doc.createdAt),
  };

  if (doc.role === "operator" && doc.doctorProfile) {
    const profile: AnyRecord = doc.doctorProfile;
    const department = profile.department;
    result.doctorProfile = {
      verificationStatus: (profile.verificationStatus ?? "pending") as VerificationStatus,
      ...(department && typeof department === "object" && department.name !== undefined
        ? { department: serializeDepartment(department) }
        : {}),
      licenseNumber: str(profile.licenseNumber),
      licenseDocumentUrl: str(profile.licenseDocumentUrl),
      clinicName: str(profile.clinicName),
      experienceYears: num(profile.experienceYears),
      fee: num(profile.fee),
      conditionsTreated: Array.isArray(profile.conditionsTreated)
        ? profile.conditionsTreated.map((item: unknown) => String(item))
        : [],
      verifiedBadge: Boolean(profile.verifiedBadge),
      ratingAvg: num(profile.ratingAvg),
      ratingCount: num(profile.ratingCount),
      verificationFeedback: str(profile.verificationFeedback),
    };
  }

  return result;
}

export function serializeAdminUser(doc: AnyRecord): AnyRecord {
  const result: AnyRecord = {
    _id: str(doc._id),
    name: str(doc.name),
    email: str(doc.email),
    role: doc.role as Role,
    image: str(doc.image),
    isSuspended: Boolean(doc.isSuspended),
    createdAt: toIso(doc.createdAt),
  };
  if (doc.role === "operator") {
    result.doctorProfile = {
      verificationStatus: (doc.doctorProfile?.verificationStatus ?? "pending") as VerificationStatus,
    };
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Slots                                                                       */
/* -------------------------------------------------------------------------- */

export interface SerializedSlot {
  _id: string;
  doctorId: string;
  date: string;
  startTime: string;
  endTime: string;
  fee: number;
  mode: SlotMode;
  status: SlotStatus;
}

export function serializeSlot(doc: AnyRecord): SerializedSlot {
  return {
    _id: str(doc._id),
    doctorId: refId(doc.doctorId),
    date: str(doc.date),
    startTime: str(doc.startTime),
    endTime: str(doc.endTime),
    fee: num(doc.fee),
    mode: doc.mode as SlotMode,
    status: (doc.status ?? "open") as SlotStatus,
  };
}

/* -------------------------------------------------------------------------- */
/* Reviews, payments, appointments                                             */
/* -------------------------------------------------------------------------- */

export function serializeReview(doc: AnyRecord): AnyRecord {
  const patient = doc.patientId;
  const patientObj = patient && typeof patient === "object" ? patient : {};
  return {
    _id: str(doc._id),
    rating: num(doc.rating),
    comment: str(doc.comment),
    patient: {
      name: str(patientObj.name, "Patient"),
      image: str(patientObj.image),
    },
    createdAt: toIso(doc.createdAt),
  };
}

export interface PaymentSummary {
  transactionId: string;
  bookingRef: string;
  amount: number;
  status: string;
  paidAt?: string;
}

export function serializeAppointmentPaymentSummary(payment: AnyRecord | null | undefined): PaymentSummary | undefined {
  if (!payment) return undefined;
  const summary: PaymentSummary = {
    transactionId: str(payment.transactionId),
    bookingRef: str(payment.bookingRef),
    amount: num(payment.amount),
    status: str(payment.status),
  };
  const paidAt = toIso(payment.paidAt);
  if (paidAt) summary.paidAt = paidAt;
  return summary;
}

export interface SerializedPaymentParty {
  _id: string;
  name: string;
  email?: string;
  image?: string;
}

export interface SerializedPayment {
  _id: string;
  transactionId: string;
  bookingRef: string;
  amount: number;
  currency: "BDT";
  status: string;
  paidAt?: string;
  createdAt: string;
  appointment?: {
    _id: string;
    date: string;
    startTime: string;
    mode: SlotMode;
    doctor: { name: string };
  };
  /** Present on admin ledger responses where the parties are populated. */
  patient?: SerializedPaymentParty;
  doctor?: SerializedPaymentParty;
}

/**
 * Payment shape for `/payments/mine`, operator analytics and admin transactions.
 * Expects `appointmentId` populated and `appointmentId.doctorId` (name) populated.
 * Never exposes `gatewayResponse` or credentials.
 */
export function serializePayment(doc: AnyRecord): SerializedPayment {
  const result: SerializedPayment = {
    _id: str(doc._id),
    transactionId: str(doc.transactionId),
    bookingRef: str(doc.bookingRef),
    amount: num(doc.amount),
    currency: "BDT",
    status: str(doc.status),
    createdAt: toIso(doc.createdAt) ?? new Date(0).toISOString(),
  };
  const paidAt = toIso(doc.paidAt);
  if (paidAt) result.paidAt = paidAt;

  const appointment = doc.appointmentId;
  if (appointment && typeof appointment === "object" && appointment.date) {
    const doctor = appointment.doctorId;
    const doctorName =
      doctor && typeof doctor === "object" ? str(doctor.name, "Doctor") : "";
    result.appointment = {
      _id: str(appointment._id),
      date: str(appointment.date),
      startTime: str(appointment.startTime),
      mode: appointment.mode as SlotMode,
      doctor: { name: doctorName },
    };
  }

  const serializeParty = (value: unknown): SerializedPaymentParty | undefined => {
    if (!value || typeof value !== "object" || !("name" in value)) return undefined;
    const party = value as AnyRecord;
    const serialized: SerializedPaymentParty = {
      _id: str(party._id),
      name: str(party.name),
    };
    if (party.email) serialized.email = str(party.email);
    if (party.image) serialized.image = str(party.image);
    return serialized;
  };

  const patientParty = serializeParty(doc.patientId);
  if (patientParty) result.patient = patientParty;
  const doctorParty = serializeParty(doc.doctorId);
  if (doctorParty) result.doctor = doctorParty;

  return result;
}

export function serializeAppointment(
  doc: AnyRecord,
  payment?: AnyRecord | null
): AnyRecord {
  const doctor = doc.doctorId && typeof doc.doctorId === "object" ? doc.doctorId : {};
  const doctorProfile = doctor.doctorProfile ?? {};
  const department = doctorProfile.department;
  const patient = doc.patientId && typeof doc.patientId === "object" ? doc.patientId : {};

  const result: AnyRecord = {
    _id: str(doc._id),
    slotId: refId(doc.slotId),
    date: str(doc.date),
    startTime: str(doc.startTime),
    endTime: str(doc.endTime),
    mode: doc.mode as SlotMode,
    fee: num(doc.fee),
    status: doc.status as AppointmentStatus,
    paymentStatus: str(doc.paymentStatus, "unpaid"),
    attendance: (doc.attendance ?? "unmarked") as Attendance,
    createdAt: toIso(doc.createdAt),
    doctor: {
      _id: str(doctor._id),
      name: str(doctor.name, "Doctor"),
      image: str(doctor.image),
      department: {
        name: department && typeof department === "object" ? str(department.name) : "",
      },
      clinicName: str(doctorProfile.clinicName),
      licenseNumber: str(doctorProfile.licenseNumber),
    },
    patient: {
      _id: str(patient._id),
      name: str(patient.name, "Patient"),
      image: str(patient.image),
      ...(patient.phone ? { phone: str(patient.phone) } : {}),
      ...(patient.email ? { email: str(patient.email) } : {}),
    },
  };

  if (doc.symptoms) result.symptoms = str(doc.symptoms);
  if (doc.cancelReason) result.cancelReason = str(doc.cancelReason);
  if (doc.cancelledByRole) result.cancelledByRole = str(doc.cancelledByRole);

  if (doc.prescription) {
    const medications = Array.isArray(doc.prescription.medications)
      ? doc.prescription.medications.map((item: AnyRecord) => ({
          name: str(item.name),
          dosage: str(item.dosage),
          frequency: str(item.frequency),
          duration: str(item.duration),
        }))
      : [];
    result.prescription = {
      medications,
      ...(doc.prescription.advice ? { advice: str(doc.prescription.advice) } : {}),
      ...(doc.prescription.notes ? { notes: str(doc.prescription.notes) } : {}),
    };
  }

  const paymentSummary = serializeAppointmentPaymentSummary(payment);
  if (paymentSummary) result.payment = paymentSummary;

  return result;
}

/* -------------------------------------------------------------------------- */
/* Misc public                                                                 */
/* -------------------------------------------------------------------------- */

export function serializeTestimonial(doc: AnyRecord): AnyRecord {
  const result: AnyRecord = {
    _id: str(doc._id),
    patientName: str(doc.patientName),
    location: str(doc.location),
    quote: str(doc.quote),
    rating: num(doc.rating),
  };
  if (doc.image) result.image = str(doc.image);
  return result;
}

export function serializeContactTicket(doc: AnyRecord): AnyRecord {
  return {
    _id: str(doc._id),
    name: str(doc.name),
    email: str(doc.email),
    ...(doc.phone ? { phone: str(doc.phone) } : {}),
    subject: str(doc.subject),
    message: str(doc.message),
    status: (doc.status ?? "new") as ContactTicketStatus,
    createdAt: toIso(doc.createdAt),
  };
}

export interface SerializedAiResponse {
  reply: string;
  departments: Array<{ name: string; slug: string }>;
  doctors: SerializedDoctorCard[];
  urgency: Urgency;
  disclaimer: string;
}
