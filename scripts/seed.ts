/**
 * Vonmed demo seed — idempotent.
 *
 * Usage:
 *   npm run seed
 *   npm run seed -- --force   (required when NODE_ENV=production)
 *
 * - Upserts the 6 departments, the admin account, 12 approved doctors with
 *   realistic portraits, 3 pending doctor applications, the demo patient and
 *   4 supporting patients.
 * - Regenerates demo transactional data (slots, 24 completed/active
 *   appointments, payments, reviews) and 8 testimonials with patient avatars
 *   so re-running yields the same demo state.
 * - Recomputes doctor ratingAvg/ratingCount from seeded reviews.
 * - Requires `--force` in production because demo transactional tables are
 *   reset before regeneration.
 */
import { Types } from "mongoose";
import { connectDB, disconnectDB } from "../src/config/db";
import { env } from "../src/config/env";
import {
  Appointment,
  Department,
  Payment,
  PlatformStats,
  Review,
  Slot,
  Testimonial,
  User,
  createDefaultDoctorProfile,
  type IDoctorProfile,
  type UserDocument,
} from "../src/models";
import {
  BCRYPT_ROUNDS,
} from "../src/models/User";
import {
  addDaysISO,
  dhakaNow,
  timeToMinutes,
  todayDhaka,
} from "../src/utils/dates";
import type {
  AppointmentPaymentStatus,
  AppointmentStatus,
  Attendance,
  CancelledByRole,
  PaymentStatus,
  Role,
  SlotMode,
  SlotStatus,
  VerificationStatus,
} from "../src/types/domain";
import bcrypt from "bcryptjs";

/* -------------------------------------------------------------------------- */
/* Static demo definitions                                                    */
/* -------------------------------------------------------------------------- */

interface DepartmentSpec {
  name: string;
  slug: string;
  icon: string;
  description: string;
}

const DEPARTMENTS: readonly DepartmentSpec[] = [
  {
    name: "Cardiology",
    slug: "cardiology",
    icon: "HeartPulse",
    description:
      "Comprehensive heart care for chest pain, high blood pressure, arrhythmia and long-term cardiac health.",
  },
  {
    name: "Neurology",
    slug: "neurology",
    icon: "Brain",
    description:
      "Diagnosis and management of headaches, seizures, stroke recovery, nerve pain and other brain and nervous system conditions.",
  },
  {
    name: "Pediatrics",
    slug: "pediatrics",
    icon: "Baby",
    description:
      "Gentle, family-centred care for newborns, children and adolescents — from fever and nutrition to growth and vaccination.",
  },
  {
    name: "Dermatology",
    slug: "dermatology",
    icon: "Sparkles",
    description:
      "Expert care for skin, hair and nail conditions including acne, eczema, allergies, infections and pigmentation concerns.",
  },
  {
    name: "Orthopedics",
    slug: "orthopedics",
    icon: "Bone",
    description:
      "Treatment for bone, joint and spine problems — fractures, arthritis, back and knee pain, and sports injuries.",
  },
  {
    name: "General Medicine",
    slug: "general-medicine",
    icon: "Stethoscope",
    description:
      "Your first point of care for everyday illnesses, fevers, diabetes, blood pressure and preventive health check-ups.",
  },
];

const DEMO_DOCTOR_EMAIL = "operator@vonmed.com";
const DEMO_DOCTOR_PASSWORD = "Doctor@1234";
const DEMO_PATIENT_EMAIL = "patient@vonmed.com";
const DEMO_PATIENT_PASSWORD = "Patient@1234";
const SUPPORT_PATIENT_PASSWORD = "Patient@1234";

interface DoctorSpec {
  email: string;
  name: string;
  phone: string;
  location: string;
  bio: string;
  image: string;
  departmentSlug: string;
  clinicName: string;
  experienceYears: number;
  fee: number;
  licenseNumber: string;
  licenseDocumentUrl: string;
  conditionsTreated: string[];
  verificationStatus: VerificationStatus;
  verifiedBadge: boolean;
}

function licenseUrl(file: string): string {
  return `${env.BACKEND_URL}/licenses/${file}`;
}

/** Square, face-cropped portrait for doctor profile cards. */
function doctorPortrait(id: string): string {
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&crop=faces&w=800&h=800&q=80`;
}

/** Compact avatar used in reviews, appointments and testimonials. */
function avatar(id: string): string {
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&crop=faces&w=256&h=256&q=80`;
}

const DOCTORS: readonly DoctorSpec[] = [
  /* ---------------------------- Approved (12) ---------------------------- */
  {
    email: DEMO_DOCTOR_EMAIL,
    name: "Dr. Farhana Rahman",
    phone: "+8801711000101",
    location: "Dhanmondi, Dhaka",
    bio: "Dr. Farhana Rahman is a consultant cardiologist with 14 years of experience managing coronary artery disease, hypertension and heart rhythm disorders. She leads the cardiology clinic at Square Hospital and focuses on preventive heart care.",
    image: "/images/doc-farhana.jpg",
    departmentSlug: "cardiology",
    clinicName: "Square Hospital",
    experienceYears: 14,
    fee: 1500,
    licenseNumber: "BMDC-A-45123",
    licenseDocumentUrl: licenseUrl("sample-license-1.pdf"),
    conditionsTreated: ["Chest pain", "Hypertension", "Heart failure", "Arrhythmia"],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "imran.khan@vonmed.com",
    name: "Dr. Imran Hossain Khan",
    phone: "+8801711000102",
    location: "Panthapath, Dhaka",
    bio: "Dr. Imran Hossain Khan has 18 years of experience in interventional and preventive cardiology. He has a special interest in cholesterol management, palpitations and post-angioplasty rehabilitation.",
    image: doctorPortrait("photo-1612531386530-97286d97c2d2"),
    departmentSlug: "cardiology",
    clinicName: "Labaid Specialized Hospital",
    experienceYears: 18,
    fee: 2500,
    licenseNumber: "BMDC-A-38940",
    licenseDocumentUrl: licenseUrl("sample-license-2.pdf"),
    conditionsTreated: [
      "Coronary artery disease",
      "High cholesterol",
      "Palpitations",
      "Post-angioplasty care",
    ],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "nusrat.chowdhury@vonmed.com",
    name: "Dr. Nusrat Jahan Chowdhury",
    phone: "+8801711000103",
    location: "Gulshan, Dhaka",
    bio: "Dr. Nusrat Jahan Chowdhury is a neurologist with 12 years of experience treating migraine, epilepsy and stroke survivors. She combines careful clinical assessment with clear, practical follow-up plans for her patients.",
    image: "/images/doc-nusrat.jpg",
    departmentSlug: "neurology",
    clinicName: "Evercare Hospital Dhaka",
    experienceYears: 12,
    fee: 2200,
    licenseNumber: "BMDC-A-51207",
    licenseDocumentUrl: licenseUrl("sample-license-3.pdf"),
    conditionsTreated: ["Migraine", "Epilepsy", "Stroke rehabilitation", "Peripheral neuropathy"],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "shahriar.kabir@vonmed.com",
    name: "Dr. Shahriar Kabir",
    phone: "+8801711000104",
    location: "Agrabad, Chattogram",
    bio: "Dr. Shahriar Kabir has 16 years of experience in neurology, with a focus on movement disorders and memory clinics. He is known for explaining complex neurological conditions in simple language.",
    image: doctorPortrait("photo-1637059824899-a441006a6875"),
    departmentSlug: "neurology",
    clinicName: "Chattogram Medical Centre",
    experienceYears: 16,
    fee: 2000,
    licenseNumber: "BMDC-A-33418",
    licenseDocumentUrl: licenseUrl("sample-license-1.pdf"),
    conditionsTreated: ["Parkinson's disease", "Memory loss", "Vertigo", "Tremor"],
    verificationStatus: "approved",
    verifiedBadge: false,
  },
  {
    email: "sabrina.ahmed@vonmed.com",
    name: "Dr. Sabrina Ahmed",
    phone: "+8801711000105",
    location: "Mirpur, Dhaka",
    bio: "Dr. Sabrina Ahmed is a paediatrician with 11 years of experience caring for newborns, children and adolescents. She has a gentle approach with young patients and supports parents with practical home-care advice.",
    image: doctorPortrait("photo-1614608682850-e0d6ed316d47"),
    departmentSlug: "pediatrics",
    clinicName: "Dhaka Shishu Hospital",
    experienceYears: 11,
    fee: 1200,
    licenseNumber: "BMDC-A-54882",
    licenseDocumentUrl: licenseUrl("sample-license-2.pdf"),
    conditionsTreated: ["Child fever", "Vaccination guidance", "Growth concerns", "Pediatric asthma"],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "mahmudul.hasan@vonmed.com",
    name: "Dr. Mahmudul Hasan",
    phone: "+8801711000106",
    location: "Nasirabad, Chattogram",
    bio: "Dr. Mahmudul Hasan has 9 years of experience in general paediatrics and newborn care. He focuses on childhood nutrition, hydration and helping families manage common childhood illnesses confidently.",
    image: "/images/doc-mahmud.jpg",
    departmentSlug: "pediatrics",
    clinicName: "Parkview Hospital Chattogram",
    experienceYears: 9,
    fee: 800,
    licenseNumber: "BMDC-A-60117",
    licenseDocumentUrl: licenseUrl("sample-license-3.pdf"),
    conditionsTreated: ["Newborn care", "Child diarrhoea", "Child nutrition", "Food allergies"],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "tanzila.akter@vonmed.com",
    name: "Dr. Tanzila Akter",
    phone: "+8801711000107",
    location: "Banani, Dhaka",
    bio: "Dr. Tanzila Akter is a dermatologist with 8 years of experience treating acne, eczema, psoriasis and hair loss. She believes in simple, evidence-based skincare routines that patients can maintain long term.",
    image: doctorPortrait("photo-1651008376811-b90baee60c1f"),
    departmentSlug: "dermatology",
    clinicName: "Popular Diagnostic Centre",
    experienceYears: 8,
    fee: 1500,
    licenseNumber: "BMDC-A-58903",
    licenseDocumentUrl: licenseUrl("sample-license-1.pdf"),
    conditionsTreated: ["Acne", "Eczema", "Psoriasis", "Hair fall"],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "rezaul.karim@vonmed.com",
    name: "Dr. Rezaul Karim",
    phone: "+8801711000108",
    location: "Zindabazar, Sylhet",
    bio: "Dr. Rezaul Karim has 13 years of experience in dermatology, managing skin infections, pigmentation and allergic skin disease. He provides clear treatment plans for both clinic and online follow-ups.",
    image: doctorPortrait("photo-1612349317150-e413f6a5b16d"),
    departmentSlug: "dermatology",
    clinicName: "Skin & VD Hospital Sylhet",
    experienceYears: 13,
    fee: 1300,
    licenseNumber: "BMDC-A-41126",
    licenseDocumentUrl: licenseUrl("sample-license-2.pdf"),
    conditionsTreated: ["Fungal infections", "Vitiligo", "Allergic dermatitis", "Scabies"],
    verificationStatus: "approved",
    verifiedBadge: false,
  },
  {
    email: "arif.sarker@vonmed.com",
    name: "Dr. Arif Mahmud Sarker",
    phone: "+8801711000109",
    location: "Mohakhali, Dhaka",
    bio: "Dr. Arif Mahmud Sarker is an orthopaedic surgeon with 20 years of experience in trauma, sports injuries and joint care. He emphasises early rehabilitation and safe return to daily activity.",
    image: doctorPortrait("photo-1622902046580-2b47f47f5471"),
    departmentSlug: "orthopedics",
    clinicName: "NITOR",
    experienceYears: 20,
    fee: 2800,
    licenseNumber: "BMDC-A-29874",
    licenseDocumentUrl: licenseUrl("sample-license-3.pdf"),
    conditionsTreated: ["Knee pain", "Fracture care", "Lower back pain", "Sports injuries"],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "mitu.chowdhury@vonmed.com",
    name: "Dr. Mitu Chowdhury",
    phone: "+8801711000110",
    location: "Sonadanga, Khulna",
    bio: "Dr. Mitu Chowdhury has 10 years of experience in orthopaedics with a special interest in spine health and arthritis care. She guides patients through exercise-based recovery alongside medical treatment.",
    image: doctorPortrait("photo-1527613426441-4da17471b66d"),
    departmentSlug: "orthopedics",
    clinicName: "Khulna City Medical Centre",
    experienceYears: 10,
    fee: 1800,
    licenseNumber: "BMDC-A-57730",
    licenseDocumentUrl: licenseUrl("sample-license-1.pdf"),
    conditionsTreated: ["Shoulder pain", "Osteoarthritis", "Spine disorders", "Physiotherapy guidance"],
    verificationStatus: "approved",
    verifiedBadge: false,
  },
  {
    email: "kamrul.islam@vonmed.com",
    name: "Dr. Kamrul Islam",
    phone: "+8801711000111",
    location: "Shahbagh, Dhaka",
    bio: "Dr. Kamrul Islam is a general physician with 22 years of experience managing diabetes, hypertension, thyroid disease and undiagnosed fevers. He takes time to explain test results and lifestyle goals.",
    image: "/images/doc-kamrul.jpg",
    departmentSlug: "general-medicine",
    clinicName: "Dhaka Medical College Hospital",
    experienceYears: 22,
    fee: 3000,
    licenseNumber: "BMDC-A-27455",
    licenseDocumentUrl: licenseUrl("sample-license-2.pdf"),
    conditionsTreated: ["Diabetes", "Hypertension", "Fever of unknown origin", "Thyroid disorders"],
    verificationStatus: "approved",
    verifiedBadge: true,
  },
  {
    email: "sadia.sultana@vonmed.com",
    name: "Dr. Sadia Sultana",
    phone: "+8801711000112",
    location: "Shaheb Bazar, Rajshahi",
    bio: "Dr. Sadia Sultana has 6 years of experience in general medicine, focusing on common infections, anaemia and preventive health check-ups. She is known for her friendly and thorough consultations.",
    image: doctorPortrait("photo-1666214280557-f1b5022eb634"),
    departmentSlug: "general-medicine",
    clinicName: "Rajshahi Medical College Hospital",
    experienceYears: 6,
    fee: 1000,
    licenseNumber: "BMDC-A-62341",
    licenseDocumentUrl: licenseUrl("sample-license-3.pdf"),
    conditionsTreated: [
      "Common cold and flu",
      "Gastric problems",
      "Anemia",
      "Preventive health checkups",
    ],
    verificationStatus: "approved",
    verifiedBadge: false,
  },

  /* ------------------------ Pending applications (3) ---------------------- */
  {
    email: "rafiqul.islam@vonmed.com",
    name: "Dr. Rafiqul Islam",
    phone: "+8801711000113",
    location: "Uttara, Dhaka",
    bio: "Dr. Rafiqul Islam has 6 years of experience in cardiology and is applying to join Vonmed's cardiology panel. He has a special interest in hypertension and preventive heart checks.",
    image: doctorPortrait("photo-1582750433449-648ed127bb54"),
    departmentSlug: "cardiology",
    clinicName: "Labaid Diagnostic Centre, Uttara",
    experienceYears: 6,
    fee: 1000,
    licenseNumber: "BMDC-A-78231",
    licenseDocumentUrl: licenseUrl("sample-license-1.pdf"),
    conditionsTreated: ["Chest discomfort", "Hypertension", "High cholesterol"],
    verificationStatus: "pending",
    verifiedBadge: false,
  },
  {
    email: "farzana.yasmin@vonmed.com",
    name: "Dr. Farzana Yasmin",
    phone: "+8801711000114",
    location: "Khulshi, Chattogram",
    bio: "Dr. Farzana Yasmin has 7 years of experience in dermatology and is awaiting credential verification. She treats acne, eczema and allergic skin conditions with a patient-centred approach.",
    image: doctorPortrait("photo-1591604021695-0c69b7c05981"),
    departmentSlug: "dermatology",
    clinicName: "Comfort Diagnostic Centre",
    experienceYears: 7,
    fee: 1200,
    licenseNumber: "BMDC-A-81456",
    licenseDocumentUrl: licenseUrl("sample-license-2.pdf"),
    conditionsTreated: ["Acne", "Eczema", "Skin allergies"],
    verificationStatus: "pending",
    verifiedBadge: false,
  },
  {
    email: "tanjir.hossain@vonmed.com",
    name: "Dr. Tanjir Hossain",
    phone: "+8801711000115",
    location: "Amberkhana, Sylhet",
    bio: "Dr. Tanjir Hossain has 8 years of experience in general medicine and has applied to offer consultations on Vonmed. He manages fevers, respiratory infections and diabetes follow-up.",
    image: doctorPortrait("photo-1584467735815-f778f274e296"),
    departmentSlug: "general-medicine",
    clinicName: "Mount Adora Hospital, Sylhet",
    experienceYears: 8,
    fee: 1000,
    licenseNumber: "BMDC-A-84977",
    licenseDocumentUrl: licenseUrl("sample-license-3.pdf"),
    conditionsTreated: ["Fever", "Diabetes follow-up", "Respiratory infections"],
    verificationStatus: "pending",
    verifiedBadge: false,
  },
];

interface PatientSpec {
  email: string;
  name: string;
  phone: string;
  location: string;
  bio: string;
  image: string;
}

const DEMO_PATIENT: PatientSpec = {
  email: DEMO_PATIENT_EMAIL,
  name: "Tanvir Ahmed",
  phone: "+8801712000001",
  location: "Dhanmondi, Dhaka",
  bio: "Vonmed demo patient.",
  image: avatar("photo-1507003211169-0a1dd7228f2d"),
};

const SUPPORT_PATIENTS: readonly PatientSpec[] = [
  {
    email: "ayesha.siddika@vonmed.com",
    name: "Ayesha Siddika",
    phone: "+8801811000202",
    location: "Uttara, Dhaka",
    bio: "School teacher and mother of two.",
    image: avatar("photo-1494790108377-be9c29b29330"),
  },
  {
    email: "rafiul.hasan@vonmed.com",
    name: "Rafiul Hasan",
    phone: "+8801811000203",
    location: "Nasirabad, Chattogram",
    bio: "Marketing executive who prefers online follow-ups.",
    image: avatar("photo-1500648767791-00dcc994a43e"),
  },
  {
    email: "sumaiya.akter@vonmed.com",
    name: "Sumaiya Akter",
    phone: "+8801811000204",
    location: "Zindabazar, Sylhet",
    bio: "Small business owner.",
    image: avatar("photo-1544005313-94ddf0286df2"),
  },
  {
    email: "mehedi.hasan@vonmed.com",
    name: "Mehedi Hasan",
    phone: "+8801811000205",
    location: "Sonadanga, Khulna",
    bio: "University student and amateur footballer.",
    image: avatar("photo-1506794778202-cad84cf45f1d"),
  },
];

const TESTIMONIALS: ReadonlyArray<{
  patientName: string;
  location: string;
  quote: string;
  rating: number;
  image: string;
}> = [
  {
    patientName: "Rafiqul Islam",
    location: "Dhanmondi, Dhaka",
    quote:
      "Booking a cardiology consultation took less than two minutes, and Dr. Farhana explained every test report patiently. The invoice and prescription were ready in my account right away.",
    rating: 5,
    image: avatar("photo-1472099645785-5658abf4ff4e"),
  },
  {
    patientName: "Nusrat Jahan",
    location: "Uttara, Dhaka",
    quote:
      "I consulted a neurologist online for my migraines. The video slot started on time and the follow-up advice was clear and reassuring.",
    rating: 5,
    image: avatar("photo-1580489944761-15a19d654956"),
  },
  {
    patientName: "Tahmid Hasan",
    location: "Chattogram",
    quote:
      "My son's fever worried us at night. We found a paediatrician, booked the next morning slot and got a clear treatment plan.",
    rating: 5,
    image: avatar("photo-1552058544-f2b08422138a"),
  },
  {
    patientName: "Sumaiya Akter",
    location: "Sylhet",
    quote:
      "The skin specialist reviewed my symptoms carefully and suggested a simple routine that cleared my rash within two weeks.",
    rating: 5,
    image: avatar("photo-1544005313-94ddf0286df2"),
  },
  {
    patientName: "Md. Arifur Rahman",
    location: "Khulna",
    quote:
      "After my knee injury, booking an orthopaedic consultation and paying through SSLCommerz was smooth and secure.",
    rating: 4,
    image: avatar("photo-1519085360753-af0119f7cbe7"),
  },
  {
    patientName: "Farzana Yasmin",
    location: "Rajshahi",
    quote:
      "As a busy teacher, the online general medicine consultation saved me a whole day. Genuinely helpful and easy to use.",
    rating: 5,
    image: avatar("photo-1531123897727-8f129e1688ce"),
  },
  {
    patientName: "Shamima Nasrin",
    location: "Mirpur, Dhaka",
    quote:
      "I booked an online consultation for my mother's diabetes review. The doctor went through her reports, adjusted the medicine and sent the prescription to my account within minutes.",
    rating: 5,
    image: avatar("photo-1573496359142-b8d87734a5a2"),
  },
  {
    patientName: "Jahid Hasan",
    location: "Bogura, Rajshahi",
    quote:
      "I needed an urgent orthopaedic opinion after a cycling injury. A slot was available the same afternoon and the doctor explained my X-ray clearly.",
    rating: 4,
    image: avatar("photo-1500648767791-00dcc994a43e"),
  },
];

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const SLOT_DURATION_MINUTES = 30;

/** Weekday-friendly schedule templates (Sun–Thu in Bangladesh). */
const SLOT_TEMPLATES: readonly (readonly string[])[] = [
  ["09:00", "10:00", "16:30", "17:30"],
  ["09:30", "11:00", "16:00", "18:00"],
  ["09:00", "10:30", "16:30", "19:00"],
  ["10:00", "11:30", "17:00", "18:30"],
  ["09:30", "12:00", "16:00", "18:00"],
];

const BOOKING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let paymentSequence = 0;

function addMinutesToTime(time: string, minutes: number): string {
  const minutesOfDay = timeToMinutes(time);
  if (minutesOfDay === null) throw new Error(`Invalid time: ${time}`);
  const total = (minutesOfDay + minutes) % (24 * 60);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function weekdayOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function buildBookingRef(date: string, seq: number): string {
  let value = (seq * 7919 + 104729) >>> 0;
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += BOOKING_ALPHABET[value % BOOKING_ALPHABET.length];
    value = Math.floor(value / BOOKING_ALPHABET.length) + 53;
  }
  return `VM-${date.replace(/-/g, "")}-${code}`;
}

function buildValId(date: string, seq: number): string {
  return `26${date.replace(/-/g, "").slice(2)}${String(seq).padStart(4, "0")}`;
}

const passwordHashes = new Map<string, string>();
async function passwordHash(password: string): Promise<string> {
  let hash = passwordHashes.get(password);
  if (!hash) {
    hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    passwordHashes.set(password, hash);
  }
  return hash;
}

interface UserUpsertSpec {
  name: string;
  email: string;
  password: string;
  role: Role;
  phone?: string;
  location?: string;
  bio?: string;
  image?: string;
}

async function upsertUser(
  spec: UserUpsertSpec,
  profile?: Partial<IDoctorProfile>
): Promise<UserDocument> {
  const base: Record<string, unknown> = {
    name: spec.name,
    email: spec.email.toLowerCase(),
    password: await passwordHash(spec.password),
    role: spec.role,
    image: spec.image ?? "",
    phone: spec.phone ?? "",
    bio: spec.bio ?? "",
    location: spec.location ?? "",
    provider: "credentials",
    isSuspended: false,
  };

  const update: Record<string, unknown> = { $set: base };
  if (profile) {
    update.$set = {
      ...base,
      doctorProfile: createDefaultDoctorProfile(profile),
    };
  } else {
    update.$unset = { doctorProfile: 1 };
  }

  const user = await User.findOneAndUpdate(
    { email: spec.email.toLowerCase() },
    update,
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
  );
  if (!user) throw new Error(`Failed to seed user ${spec.email}`);
  return user;
}

interface Interval {
  start: number;
  end: number;
}

const occupiedIntervals = new Map<string, Interval[]>();

function occupancyKey(doctorId: string, date: string): string {
  return `${doctorId}|${date}`;
}

function toMinutes(time: string): number {
  return timeToMinutes(time) ?? 0;
}

function reserveInterval(
  doctorId: string,
  date: string,
  startTime: string,
  endTime: string
): void {
  const key = occupancyKey(doctorId, date);
  const list = occupiedIntervals.get(key) ?? [];
  list.push({ start: toMinutes(startTime), end: toMinutes(endTime) });
  occupiedIntervals.set(key, list);
}

function hasOverlap(
  doctorId: string,
  date: string,
  startTime: string,
  endTime: string
): boolean {
  const list = occupiedIntervals.get(occupancyKey(doctorId, date)) ?? [];
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  return list.some((interval) => start < interval.end && end > interval.start);
}

/* -------------------------------------------------------------------------- */
/* Seed steps                                                                 */
/* -------------------------------------------------------------------------- */

async function seedDepartments(): Promise<Map<string, Types.ObjectId>> {
  const bySlug = new Map<string, Types.ObjectId>();
  for (const spec of DEPARTMENTS) {
    const department = await Department.findOneAndUpdate(
      { slug: spec.slug },
      {
        $set: {
          name: spec.name,
          slug: spec.slug,
          icon: spec.icon,
          description: spec.description,
          isActive: true,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );
    if (!department) throw new Error(`Failed to seed department ${spec.slug}`);
    bySlug.set(spec.slug, department._id as Types.ObjectId);
  }
  return bySlug;
}

async function seedUsers(
  departments: Map<string, Types.ObjectId>
): Promise<{
  usersByEmail: Map<string, UserDocument>;
  approvedDoctors: UserDocument[];
  pendingDoctors: UserDocument[];
}> {
  const usersByEmail = new Map<string, UserDocument>();

  // Admin (from env)
  const admin = await upsertUser({
    name: env.ADMIN_NAME,
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
    role: "admin",
    phone: "+8801711000100",
    location: "Dhaka, Bangladesh",
  });
  usersByEmail.set(admin.email, admin);

  const approvedDoctors: UserDocument[] = [];
  const pendingDoctors: UserDocument[] = [];

  for (const spec of DOCTORS) {
    const departmentId = departments.get(spec.departmentSlug);
    if (!departmentId) {
      throw new Error(`Missing department ${spec.departmentSlug}`);
    }

    const user = await upsertUser(
      {
        name: spec.name,
        email: spec.email,
        password: DEMO_DOCTOR_PASSWORD,
        role: "operator",
        phone: spec.phone,
        location: spec.location,
        bio: spec.bio,
        image: spec.image,
      },
      {
        department: departmentId,
        licenseNumber: spec.licenseNumber,
        licenseDocumentUrl: spec.licenseDocumentUrl,
        clinicName: spec.clinicName,
        experienceYears: spec.experienceYears,
        fee: spec.fee,
        conditionsTreated: spec.conditionsTreated,
        verificationStatus: spec.verificationStatus,
        verificationFeedback: "",
        verifiedBadge: spec.verifiedBadge,
        ratingAvg: 0,
        ratingCount: 0,
      }
    );

    usersByEmail.set(user.email, user);
    if (spec.verificationStatus === "approved") approvedDoctors.push(user);
    else pendingDoctors.push(user);
  }

  // Demo patient + supporting patients
  const demoPatient = await upsertUser({
    name: DEMO_PATIENT.name,
    email: DEMO_PATIENT.email,
    password: DEMO_PATIENT_PASSWORD,
    role: "user",
    phone: DEMO_PATIENT.phone,
    location: DEMO_PATIENT.location,
    bio: DEMO_PATIENT.bio,
    image: DEMO_PATIENT.image,
  });
  usersByEmail.set(demoPatient.email, demoPatient);

  for (const spec of SUPPORT_PATIENTS) {
    const patient = await upsertUser({
      name: spec.name,
      email: spec.email,
      password: SUPPORT_PATIENT_PASSWORD,
      role: "user",
      phone: spec.phone,
      location: spec.location,
      bio: spec.bio,
      image: spec.image,
    });
    usersByEmail.set(patient.email, patient);
  }

  return { usersByEmail, approvedDoctors, pendingDoctors };
}

async function resetDemoTransactions(): Promise<void> {
  await Review.deleteMany({});
  await Payment.deleteMany({});
  await Appointment.deleteMany({});
  await Slot.deleteMany({});
}

interface MedicationSpec {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
}

interface PrescriptionSpec {
  medications: MedicationSpec[];
  advice?: string;
  notes?: string;
}

interface CompletedAppointmentSpec {
  doctorEmail: string;
  patientEmail: string;
  daysAgo: number;
  startTime: string;
  mode: SlotMode;
  symptoms: string;
  review: { rating: number; comment: string };
  prescription?: PrescriptionSpec;
}

const COMPLETED_APPOINTMENTS: readonly CompletedAppointmentSpec[] = [
  {
    doctorEmail: DEMO_DOCTOR_EMAIL,
    patientEmail: DEMO_PATIENT_EMAIL,
    daysAgo: 18,
    startTime: "10:00",
    mode: "in-person",
    symptoms: "Chest tightness after climbing stairs for the past two weeks.",
    review: {
      rating: 5,
      comment:
        "Dr. Farhana explained my ECG and blood pressure plan clearly. I felt heard and much less anxious after the consultation.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Bisoprolol",
          dosage: "2.5 mg",
          frequency: "Once daily after breakfast",
          duration: "30 days",
        },
        {
          name: "Tab. Atorvastatin",
          dosage: "10 mg",
          frequency: "Once daily at night",
          duration: "30 days",
        },
      ],
      advice: "Check blood pressure twice daily and reduce salt intake.",
      notes:
        "ECG showed normal sinus rhythm. Review with a lipid profile after 4 weeks.",
    },
  },
  {
    doctorEmail: "imran.khan@vonmed.com",
    patientEmail: "ayesha.siddika@vonmed.com",
    daysAgo: 12,
    startTime: "17:00",
    mode: "online",
    symptoms: "Palpitations and high cholesterol on a recent health check.",
    review: {
      rating: 5,
      comment:
        "Thorough review of my reports over video and a clear diet and medicine plan.",
    },
  },
  {
    doctorEmail: "nusrat.chowdhury@vonmed.com",
    patientEmail: "rafiul.hasan@vonmed.com",
    daysAgo: 25,
    startTime: "11:00",
    mode: "in-person",
    symptoms: "Recurring migraine with blurred vision for three months.",
    review: {
      rating: 5,
      comment:
        "She listened to my migraine history in detail and the treatment plan has genuinely helped.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Sumatriptan",
          dosage: "50 mg",
          frequency: "At the onset of migraine; may repeat once after 2 hours",
          duration: "As needed (max 2 doses per attack)",
        },
      ],
      advice:
        "Maintain a headache diary, stay hydrated and avoid skipping meals.",
      notes:
        "Neurological examination unremarkable. Follow up in 6 weeks or earlier if frequency increases.",
    },
  },
  {
    doctorEmail: "shahriar.kabir@vonmed.com",
    patientEmail: DEMO_PATIENT_EMAIL,
    daysAgo: 9,
    startTime: "16:00",
    mode: "online",
    symptoms: "Hand tremor and occasional dizziness when standing up.",
    review: {
      rating: 4,
      comment:
        "Detailed assessment and useful advice. The online call ran a little late but was worth the wait.",
    },
  },
  {
    doctorEmail: "sabrina.ahmed@vonmed.com",
    patientEmail: "sumaiya.akter@vonmed.com",
    daysAgo: 21,
    startTime: "10:30",
    mode: "in-person",
    symptoms: "My child has a persistent dry cough at night and mild wheezing.",
    review: {
      rating: 5,
      comment:
        "She was wonderful with my son and explained exactly how to use the inhaler and syrup.",
    },
    prescription: {
      medications: [
        {
          name: "Syp. Salbutamol",
          dosage: "2.5 ml",
          frequency: "Three times daily as needed",
          duration: "7 days",
        },
      ],
      advice:
        "Keep the child away from dust and smoke. Use steam if the cough worsens at night.",
      notes:
        "Mild chest congestion. No fever or breathing difficulty at rest.",
    },
  },
  {
    doctorEmail: "mahmudul.hasan@vonmed.com",
    patientEmail: "mehedi.hasan@vonmed.com",
    daysAgo: 15,
    startTime: "12:00",
    mode: "in-person",
    symptoms: "Recurring loose stools and poor appetite in my 4-year-old son.",
    review: {
      rating: 4,
      comment:
        "Good advice on hydration and food. The clinic visit was quick and well organised.",
    },
  },
  {
    doctorEmail: "tanzila.akter@vonmed.com",
    patientEmail: DEMO_PATIENT_EMAIL,
    daysAgo: 30,
    startTime: "18:00",
    mode: "online",
    symptoms: "Itchy red rash on both arms for a week.",
    review: {
      rating: 5,
      comment:
        "She reviewed my photos and identified the trigger quickly. The rash cleared up within days.",
    },
    prescription: {
      medications: [
        {
          name: "Cetirizine",
          dosage: "10 mg",
          frequency: "Once daily at night",
          duration: "7 days",
        },
        {
          name: "Hydrocortisone 1% cream",
          dosage: "Apply thinly",
          frequency: "Twice daily",
          duration: "7 days",
        },
      ],
      advice:
        "Avoid scratching and use a fragrance-free moisturiser twice daily.",
      notes:
        "Likely contact dermatitis. Review if the rash does not improve within one week.",
    },
  },
  {
    doctorEmail: "rezaul.karim@vonmed.com",
    patientEmail: "ayesha.siddika@vonmed.com",
    daysAgo: 11,
    startTime: "09:30",
    mode: "in-person",
    symptoms: "Patchy hair loss near the crown of the scalp.",
    review: {
      rating: 4,
      comment: "The doctor was reassuring and the clinic staff were helpful.",
    },
  },
  {
    doctorEmail: "arif.sarker@vonmed.com",
    patientEmail: "rafiul.hasan@vonmed.com",
    daysAgo: 20,
    startTime: "11:00",
    mode: "in-person",
    symptoms: "Knee pain and swelling after a football injury.",
    review: {
      rating: 5,
      comment:
        "He diagnosed the sprain immediately and the pain is almost gone after following his advice.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Aceclofenac",
          dosage: "100 mg",
          frequency: "Twice daily after meals",
          duration: "5 days",
        },
        {
          name: "Tab. Calcium + Vitamin D3",
          dosage: "1 tablet",
          frequency: "Once daily",
          duration: "30 days",
        },
      ],
      advice:
        "Apply ice packs for 15 minutes three times daily and avoid running for two weeks.",
      notes: "Mild ligament sprain. X-ray shows no fracture.",
    },
  },
  {
    doctorEmail: "mitu.chowdhury@vonmed.com",
    patientEmail: "sumaiya.akter@vonmed.com",
    daysAgo: 7,
    startTime: "15:00",
    mode: "online",
    symptoms: "Lower back pain after long hours sitting at work.",
    review: {
      rating: 4,
      comment:
        "Practical posture exercises and clear guidance on when to do an X-ray if it persists.",
    },
  },
  {
    doctorEmail: "kamrul.islam@vonmed.com",
    patientEmail: DEMO_PATIENT_EMAIL,
    daysAgo: 14,
    startTime: "09:00",
    mode: "in-person",
    symptoms: "Unusual fatigue, frequent thirst and a fasting sugar of 147 mg/dL.",
    review: {
      rating: 5,
      comment:
        "Dr. Kamrul explained my prediabetes clearly and set realistic lifestyle goals. Very reassuring.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Metformin",
          dosage: "500 mg",
          frequency: "Once daily after dinner",
          duration: "30 days",
        },
      ],
      advice:
        "Reduce sugary drinks, walk 30 minutes daily and monitor fasting blood sugar weekly.",
      notes:
        "HbA1c 6.9%. Start lifestyle changes and review in 4 weeks with a sugar log.",
    },
  },
  {
    doctorEmail: "sadia.sultana@vonmed.com",
    patientEmail: "mehedi.hasan@vonmed.com",
    daysAgo: 5,
    startTime: "10:00",
    mode: "online",
    symptoms: "Fever with sore throat and mild cough for two days.",
    review: {
      rating: 4,
      comment: "Kind and attentive. The medicine advice helped me recover quickly.",
    },
  },

  /* ---------- Second round of completed visits (all 12 approved) ---------- */
  {
    doctorEmail: DEMO_DOCTOR_EMAIL,
    patientEmail: "ayesha.siddika@vonmed.com",
    daysAgo: 45,
    startTime: "16:30",
    mode: "online",
    symptoms: "Occasional palpitations and raised blood pressure readings at home.",
    review: {
      rating: 5,
      comment:
        "Dr. Farhana reviewed my home BP log and ECG, adjusted my medication and explained the warning signs clearly.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Amlodipine",
          dosage: "5 mg",
          frequency: "Once daily in the morning",
          duration: "30 days",
        },
      ],
      advice:
        "Keep a daily home blood pressure log and limit added salt.",
      notes: "Home BP readings averaging 148/92 mmHg. Review in 4 weeks.",
    },
  },
  {
    doctorEmail: "imran.khan@vonmed.com",
    patientEmail: "rafiul.hasan@vonmed.com",
    daysAgo: 42,
    startTime: "10:00",
    mode: "in-person",
    symptoms: "High cholesterol on a recent health check and family history of heart disease.",
    review: {
      rating: 4,
      comment:
        "Explained my lipid profile in detail and gave practical diet and exercise targets. The clinic was busy but the consultation was thorough.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Rosuvastatin",
          dosage: "10 mg",
          frequency: "Once daily at night",
          duration: "30 days",
        },
      ],
      advice:
        "Reduce fried food, walk briskly for 30 minutes five days a week and repeat the lipid profile in 6 weeks.",
      notes: "LDL-C 4.1 mmol/L. Lifestyle changes plus statin therapy started.",
    },
  },
  {
    doctorEmail: "nusrat.chowdhury@vonmed.com",
    patientEmail: "sumaiya.akter@vonmed.com",
    daysAgo: 38,
    startTime: "10:00",
    mode: "online",
    symptoms: "Frequent headaches with disturbed sleep for the past month.",
    review: {
      rating: 5,
      comment:
        "She listened carefully to my headache pattern and sleep routine and gave a simple treatment plan that helped within a week.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Amitriptyline",
          dosage: "10 mg",
          frequency: "Once daily at bedtime",
          duration: "14 days",
        },
      ],
      advice:
        "Keep a regular sleep schedule and limit screen time for an hour before bed.",
      notes: "Follow up if headaches become more frequent or severe.",
    },
  },
  {
    doctorEmail: "shahriar.kabir@vonmed.com",
    patientEmail: "mehedi.hasan@vonmed.com",
    daysAgo: 52,
    startTime: "09:30",
    mode: "in-person",
    symptoms: "Slight numbness and tingling in the hands at night.",
    review: {
      rating: 4,
      comment:
        "A careful examination and clear explanation of the nerve test he advised. I left knowing exactly what to do next.",
    },
  },
  {
    doctorEmail: "sabrina.ahmed@vonmed.com",
    patientEmail: DEMO_PATIENT_EMAIL,
    daysAgo: 35,
    startTime: "16:30",
    mode: "online",
    symptoms: "Seasonal allergy and vaccination schedule question for my 3-year-old daughter.",
    review: {
      rating: 5,
      comment:
        "Dr. Sabrina was wonderful with our daughter and explained the allergy medicines and next vaccines step by step.",
    },
    prescription: {
      medications: [
        {
          name: "Syp. Cetirizine",
          dosage: "5 ml",
          frequency: "Once daily at night",
          duration: "5 days",
        },
      ],
      advice:
        "Keep the child away from dust and smoke. Saline nasal drops can be used if the nose is stuffy.",
      notes: "Mild allergic rhinitis. Review after two weeks if the cough persists.",
    },
  },
  {
    doctorEmail: "mahmudul.hasan@vonmed.com",
    patientEmail: "ayesha.siddika@vonmed.com",
    daysAgo: 48,
    startTime: "18:00",
    mode: "in-person",
    symptoms: "Toddler with fever and pulling at the right ear for two days.",
    review: {
      rating: 5,
      comment:
        "He checked my son's ears and throat thoroughly and explained the antibiotic course clearly. The fever was gone by the next evening.",
    },
    prescription: {
      medications: [
        {
          name: "Syp. Amoxicillin",
          dosage: "5 ml",
          frequency: "Three times daily after meals",
          duration: "5 days",
        },
        {
          name: "Syp. Paracetamol",
          dosage: "5 ml",
          frequency: "As needed for fever, at least 6 hours apart",
          duration: "3 days",
        },
      ],
      advice: "Complete the full antibiotic course and keep the child well hydrated.",
      notes: "Right-sided acute otitis media. Follow up if fever persists beyond 48 hours.",
    },
  },
  {
    doctorEmail: "tanzila.akter@vonmed.com",
    patientEmail: "rafiul.hasan@vonmed.com",
    daysAgo: 55,
    startTime: "10:30",
    mode: "online",
    symptoms: "Acne breakouts and dark spots on the face for six months.",
    review: {
      rating: 4,
      comment:
        "Helpful and practical skincare advice. The routine she suggested is simple and my breakouts have reduced a lot.",
    },
    prescription: {
      medications: [
        {
          name: "Gel. Adapalene 0.1%",
          dosage: "Pea-sized amount",
          frequency: "Apply at night on dry skin",
          duration: "6 weeks",
        },
        {
          name: "Gel. Benzoyl peroxide 2.5%",
          dosage: "Thin layer",
          frequency: "Apply in the morning",
          duration: "6 weeks",
        },
      ],
      advice:
        "Use a gentle face wash and apply daily sunscreen. Avoid picking at spots.",
      notes: "Mild to moderate acne vulgaris. Review in 6 weeks.",
    },
  },
  {
    doctorEmail: "rezaul.karim@vonmed.com",
    patientEmail: "sumaiya.akter@vonmed.com",
    daysAgo: 40,
    startTime: "17:00",
    mode: "in-person",
    symptoms: "Recurring fungal infection between the toes and on the sole for months.",
    review: {
      rating: 5,
      comment:
        "He treated the infection properly and explained how to prevent it from returning. I finally feel comfortable walking again.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Fluconazole",
          dosage: "150 mg",
          frequency: "Once weekly",
          duration: "4 weeks",
        },
        {
          name: "Cream. Terbinafine",
          dosage: "Thin layer",
          frequency: "Apply twice daily",
          duration: "4 weeks",
        },
      ],
      advice: "Keep feet dry, change socks daily and avoid sharing footwear.",
      notes: "Tinea pedis. Review after 4 weeks if not completely clear.",
    },
  },
  {
    doctorEmail: "arif.sarker@vonmed.com",
    patientEmail: "mehedi.hasan@vonmed.com",
    daysAgo: 58,
    startTime: "17:00",
    mode: "online",
    symptoms: "Right shoulder pain and stiffness after a gym injury.",
    review: {
      rating: 5,
      comment:
        "He reviewed my X-ray over video and walked me through the physiotherapy exercises. My shoulder movement is much better now.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Naproxen",
          dosage: "500 mg",
          frequency: "Twice daily after meals",
          duration: "5 days",
        },
        {
          name: "Tab. Esomeprazole",
          dosage: "20 mg",
          frequency: "Once daily before breakfast",
          duration: "5 days",
        },
      ],
      advice:
        "Apply ice for 15 minutes twice daily, avoid overhead lifting for two weeks and continue physiotherapy.",
      notes: "Rotator cuff strain. X-ray shows no fracture or dislocation.",
    },
  },
  {
    doctorEmail: "mitu.chowdhury@vonmed.com",
    patientEmail: DEMO_PATIENT_EMAIL,
    daysAgo: 33,
    startTime: "09:00",
    mode: "in-person",
    symptoms: "Lower back stiffness and pain after long hours at a desk.",
    review: {
      rating: 4,
      comment:
        "Dr. Mitu showed me posture corrections and a short stretching routine. My back pain has eased a lot in two weeks.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Paracetamol",
          dosage: "500 mg",
          frequency: "As needed for pain, up to three times daily",
          duration: "5 days",
        },
      ],
      advice:
        "Take a short walk every hour, do core-strengthening exercises daily and avoid lifting heavy weights.",
      notes: "Mechanical lower back pain. No red flags on examination.",
    },
  },
  {
    doctorEmail: "kamrul.islam@vonmed.com",
    patientEmail: "ayesha.siddika@vonmed.com",
    daysAgo: 50,
    startTime: "17:30",
    mode: "online",
    symptoms: "Routine follow-up for hypothyroidism and borderline blood sugar.",
    review: {
      rating: 5,
      comment:
        "A very patient physician. He reviewed my thyroid and sugar reports and explained every value before adjusting my dose.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Levothyroxine",
          dosage: "50 mcg",
          frequency: "Once daily on an empty stomach",
          duration: "30 days",
        },
      ],
      advice:
        "Take the tablet 30 minutes before breakfast and repeat TSH and fasting blood sugar in 6 weeks.",
      notes: "TSH 5.8 mIU/L. Dose increased from 25 mcg to 50 mcg daily.",
    },
  },
  {
    doctorEmail: "sadia.sultana@vonmed.com",
    patientEmail: "rafiul.hasan@vonmed.com",
    daysAgo: 36,
    startTime: "18:00",
    mode: "in-person",
    symptoms: "High fever, body ache and weakness for three days.",
    review: {
      rating: 4,
      comment:
        "She examined me carefully, ruled out dengue complications and explained the warning signs clearly. I recovered within a week.",
    },
    prescription: {
      medications: [
        {
          name: "Tab. Paracetamol",
          dosage: "650 mg",
          frequency: "Every 6 hours as needed for fever",
          duration: "3 days",
        },
      ],
      advice:
        "Drink plenty of fluids, rest and monitor your temperature twice daily.",
      notes: "CBC and dengue NS1 negative. Viral fever — review if fever lasts beyond 5 days.",
    },
  },
];

interface SlotSeedInput {
  doctorId: Types.ObjectId;
  date: string;
  startTime: string;
  fee: number;
  mode: SlotMode;
  status: SlotStatus;
}

async function createSeedSlot(input: SlotSeedInput) {
  const endTime = addMinutesToTime(input.startTime, SLOT_DURATION_MINUTES);
  const slot = await Slot.create({
    doctorId: input.doctorId,
    date: input.date,
    startTime: input.startTime,
    endTime,
    fee: input.fee,
    mode: input.mode,
    status: input.status,
  });
  reserveInterval(String(input.doctorId), input.date, input.startTime, endTime);
  return slot;
}

interface AppointmentSeedInput {
  slot: Awaited<ReturnType<typeof createSeedSlot>>;
  patientId: Types.ObjectId;
  status: AppointmentStatus;
  paymentStatus: AppointmentPaymentStatus;
  symptoms: string;
  attendance?: Attendance;
  prescription?: PrescriptionSpec;
  cancelReason?: string;
  cancelledByRole?: CancelledByRole;
}

async function createSeedAppointment(input: AppointmentSeedInput) {
  const { slot } = input;
  return Appointment.create({
    patientId: input.patientId,
    doctorId: slot.doctorId,
    slotId: slot._id,
    date: slot.date,
    startTime: slot.startTime,
    endTime: slot.endTime,
    mode: slot.mode,
    fee: slot.fee,
    status: input.status,
    paymentStatus: input.paymentStatus,
    symptoms: input.symptoms,
    attendance: input.attendance ?? "unmarked",
    ...(input.prescription ? { prescription: input.prescription } : {}),
    ...(input.cancelReason ? { cancelReason: input.cancelReason } : {}),
    ...(input.cancelledByRole ? { cancelledByRole: input.cancelledByRole } : {}),
  });
}

async function createSeedPayment(input: {
  appointmentId: unknown;
  patientId: unknown;
  doctorId: unknown;
  date: string;
  amount: number;
  status: PaymentStatus;
  paidAt?: Date;
}): Promise<void> {
  paymentSequence += 1;
  const seq = paymentSequence;
  const bookingRef = buildBookingRef(input.date, seq);
  const referenceMs = input.paidAt ? input.paidAt.getTime() : Date.now() + seq;
  const transactionId = `VM-${String(input.appointmentId)
    .slice(-6)
    .toUpperCase()}-${Math.floor(referenceMs / 1000)}`;

  const payment: Record<string, unknown> = {
    appointmentId: input.appointmentId,
    patientId: input.patientId,
    doctorId: input.doctorId,
    amount: input.amount,
    currency: "BDT",
    provider: "sslcommerz",
    transactionId,
    bookingRef,
    status: input.status,
  };

  if (input.status === "paid") {
    const paidAt = input.paidAt ?? new Date();
    const valId = buildValId(input.date, seq);
    payment.valId = valId;
    payment.paidAt = paidAt;
    payment.gatewayResponse = {
      status: "VALID",
      tran_id: transactionId,
      val_id: valId,
      amount: input.amount,
      store_amount: Math.round(input.amount * 0.975 * 100) / 100,
      currency: "BDT",
      currency_type: "BDT",
      currency_amount: input.amount,
      bank_tran_id: `SEEDBK${input.date.replace(/-/g, "")}${String(seq).padStart(3, "0")}`,
      card_type: "VISA-SAVINGS",
      tran_date: paidAt.toISOString().slice(0, 19).replace("T", " "),
      risk_level: "0",
    };
  }

  await Payment.create(payment);
}

function dhakaDateAtNoon(date: string): Date {
  return new Date(`${date}T12:00:00+06:00`);
}

async function seedCompletedHistory(
  usersByEmail: Map<string, UserDocument>,
  today: string
): Promise<void> {
  for (const spec of COMPLETED_APPOINTMENTS) {
    const doctor = usersByEmail.get(spec.doctorEmail);
    const patient = usersByEmail.get(spec.patientEmail);
    if (!doctor || !patient) {
      throw new Error(
        `Missing user for completed appointment ${spec.doctorEmail} / ${spec.patientEmail}`
      );
    }

    const date = addDaysISO(today, -spec.daysAgo);
    const slot = await createSeedSlot({
      doctorId: doctor._id as Types.ObjectId,
      date,
      startTime: spec.startTime,
      fee: doctor.doctorProfile?.fee ?? 0,
      mode: spec.mode,
      status: "booked",
    });

    const appointment = await createSeedAppointment({
      slot,
      patientId: patient._id as Types.ObjectId,
      status: "completed",
      paymentStatus: "paid",
      symptoms: spec.symptoms,
      attendance: "present",
      prescription: spec.prescription,
    });

    const paidAt = dhakaDateAtNoon(addDaysISO(date, -1));
    await createSeedPayment({
      appointmentId: appointment._id,
      patientId: patient._id,
      doctorId: doctor._id,
      date,
      amount: doctor.doctorProfile?.fee ?? 0,
      status: "paid",
      paidAt,
    });

    await Review.create({
      appointmentId: appointment._id,
      doctorId: doctor._id,
      patientId: patient._id,
      rating: spec.review.rating,
      comment: spec.review.comment,
    });
  }
}

async function seedUpcomingAndActiveHistory(
  usersByEmail: Map<string, UserDocument>,
  today: string,
  now: Date
): Promise<void> {
  const patient = usersByEmail.get(DEMO_PATIENT_EMAIL);
  if (!patient) throw new Error("Demo patient missing");

  /* ---------- Confirmed + paid upcoming (Farhana, +2 days, in-person) ----- */
  {
    const doctor = usersByEmail.get(DEMO_DOCTOR_EMAIL);
    if (!doctor) throw new Error("Demo doctor missing");
    const date = addDaysISO(today, 2);
    const slot = await createSeedSlot({
      doctorId: doctor._id as Types.ObjectId,
      date,
      startTime: "10:00",
      fee: doctor.doctorProfile?.fee ?? 1500,
      mode: "in-person",
      status: "booked",
    });
    const appointment = await createSeedAppointment({
      slot,
      patientId: patient._id as Types.ObjectId,
      status: "confirmed",
      paymentStatus: "paid",
      symptoms: "Follow-up for blood pressure review and ECG report.",
    });
    await createSeedPayment({
      appointmentId: appointment._id,
      patientId: patient._id,
      doctorId: doctor._id,
      date,
      amount: slot.fee,
      status: "paid",
      paidAt: new Date(now.getTime() - 4 * 60 * 60 * 1000),
    });
  }

  /* ---------- Pending + unpaid upcoming (Nusrat, +3 days, online) --------- */
  {
    const doctor = usersByEmail.get("nusrat.chowdhury@vonmed.com");
    if (!doctor) throw new Error("Nusrat missing");
    const date = addDaysISO(today, 3);
    const slot = await createSeedSlot({
      doctorId: doctor._id as Types.ObjectId,
      date,
      startTime: "16:00",
      fee: doctor.doctorProfile?.fee ?? 2200,
      mode: "online",
      status: "booked",
    });
    const appointment = await createSeedAppointment({
      slot,
      patientId: patient._id as Types.ObjectId,
      status: "pending",
      paymentStatus: "unpaid",
      symptoms: "Follow-up migraine consultation after starting the headache diary.",
    });
    await createSeedPayment({
      appointmentId: appointment._id,
      patientId: patient._id,
      doctorId: doctor._id,
      date,
      amount: slot.fee,
      status: "pending",
    });
  }

  /* ---------- In progress today (Kamrul, today, in-person, paid) ---------- */
  {
    const doctor = usersByEmail.get("kamrul.islam@vonmed.com");
    if (!doctor) throw new Error("Kamrul missing");
    const slot = await createSeedSlot({
      doctorId: doctor._id as Types.ObjectId,
      date: today,
      startTime: "09:00",
      fee: doctor.doctorProfile?.fee ?? 3000,
      mode: "in-person",
      status: "booked",
    });
    const appointment = await createSeedAppointment({
      slot,
      patientId: patient._id as Types.ObjectId,
      status: "in-progress",
      paymentStatus: "paid",
      symptoms: "Diabetes and blood pressure review with new lab reports.",
      attendance: "present",
    });
    await createSeedPayment({
      appointmentId: appointment._id,
      patientId: patient._id,
      doctorId: doctor._id,
      date: today,
      amount: slot.fee,
      status: "paid",
      paidAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    });
  }

  /* ---------- Cancelled future appointment (Tanzila, +4 days, online) ----- */
  {
    const doctor = usersByEmail.get("tanzila.akter@vonmed.com");
    if (!doctor) throw new Error("Tanzila missing");
    const date = addDaysISO(today, 4);
    const slot = await createSeedSlot({
      doctorId: doctor._id as Types.ObjectId,
      date,
      startTime: "18:00",
      fee: doctor.doctorProfile?.fee ?? 1500,
      mode: "online",
      status: "booked",
    });
    const appointment = await createSeedAppointment({
      slot,
      patientId: patient._id as Types.ObjectId,
      status: "cancelled",
      paymentStatus: "unpaid",
      symptoms: "Rash follow-up consultation.",
      cancelReason: "My schedule changed — I will rebook next week.",
      cancelledByRole: "user",
    });
    await createSeedPayment({
      appointmentId: appointment._id,
      patientId: patient._id,
      doctorId: doctor._id,
      date,
      amount: slot.fee,
      status: "cancelled",
    });

    // Cancelling a future appointment releases its slot back to open.
    slot.status = "open";
    await slot.save();
  }
}

/**
 * Generate open slots across the next 14 days (today .. today+13) for every
 * approved doctor. Fridays and Saturdays are skipped (Bangladesh weekend).
 * No slot overlaps any existing appointment slot or another generated slot.
 */
async function seedOpenSlots(
  approvedDoctors: UserDocument[],
  today: string,
  now: Date
): Promise<number> {
  const currentTime = dhakaNow(now).time;
  const docs: Array<{
    doctorId: Types.ObjectId;
    date: string;
    startTime: string;
    endTime: string;
    fee: number;
    mode: SlotMode;
    status: SlotStatus;
  }> = [];

  approvedDoctors.forEach((doctor, doctorIndex) => {
    for (let dayOffset = 0; dayOffset < 14; dayOffset += 1) {
      const date = addDaysISO(today, dayOffset);
      const weekday = weekdayOf(date);
      if (weekday === 5 || weekday === 6) continue; // Fri / Sat weekend

      const template =
        SLOT_TEMPLATES[(doctorIndex * 2 + dayOffset) % SLOT_TEMPLATES.length];

      template.forEach((startTime, slotIndex) => {
        const endTime = addMinutesToTime(startTime, SLOT_DURATION_MINUTES);
        // Past slots for today are not generated.
        if (dayOffset === 0 && startTime <= currentTime) return;
        if (hasOverlap(String(doctor._id), date, startTime, endTime)) return;

        const mode: SlotMode =
          (slotIndex + doctorIndex + dayOffset) % 2 === 0 ? "in-person" : "online";
        docs.push({
          doctorId: doctor._id as Types.ObjectId,
          date,
          startTime,
          endTime,
          fee: doctor.doctorProfile?.fee ?? 0,
          mode,
          status: "open",
        });
        reserveInterval(String(doctor._id), date, startTime, endTime);
      });
    }
  });

  if (docs.length > 0) {
    await Slot.insertMany(docs, { ordered: false });
  }
  return docs.length;
}

async function seedTestimonials(): Promise<void> {
  await Testimonial.deleteMany({});
  await Testimonial.insertMany(
    TESTIMONIALS.map((item) => ({
      patientName: item.patientName,
      location: item.location,
      quote: item.quote,
      rating: item.rating,
      image: item.image,
      isFeatured: true,
    }))
  );
}

async function seedPlatformStats(): Promise<void> {
  await PlatformStats.findOneAndUpdate(
    { key: "platform" },
    {
      $setOnInsert: {
        key: "platform",
        baseConsultations: 12480,
        baseSatisfaction: 98.4,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

/** Recompute every doctor's ratingAvg/ratingCount from the Review collection. */
async function recomputeDoctorRatings(): Promise<void> {
  const rows = await Review.aggregate<{
    _id: Types.ObjectId;
    ratingAvg: number;
    ratingCount: number;
  }>([
    {
      $group: {
        _id: "$doctorId",
        ratingAvg: { $avg: "$rating" },
        ratingCount: { $sum: 1 },
      },
    },
    { $project: { _id: 1, ratingAvg: 1, ratingCount: 1 } },
  ]);

  const byDoctor = new Map(rows.map((row) => [String(row._id), row]));
  const operators = await User.find({ role: "operator" }).select("_id").lean();

  if (operators.length === 0) return;

  await User.bulkWrite(
    operators.map((operator) => {
      const row = byDoctor.get(String(operator._id));
      return {
        updateOne: {
          filter: { _id: operator._id },
          update: {
            $set: {
              "doctorProfile.ratingAvg": row
                ? Math.round(row.ratingAvg * 100) / 100
                : 0,
              "doctorProfile.ratingCount": row ? row.ratingCount : 0,
            },
          },
        },
      };
    })
  );
}

/* -------------------------------------------------------------------------- */
/* Entry point                                                                */
/* -------------------------------------------------------------------------- */

async function runSeed(): Promise<void> {
  const now = new Date();
  const today = todayDhaka(now);

  // 1. Reference data
  const departments = await seedDepartments();

  // 2. Accounts (idempotent upserts keep stable IDs)
  const { usersByEmail, approvedDoctors, pendingDoctors } = await seedUsers(
    departments
  );

  // 3. Demo transactional data is regenerated on every run.
  await resetDemoTransactions();
  occupiedIntervals.clear();
  paymentSequence = 0;

  // 4. Past completed consultations + reviews + payments
  await seedCompletedHistory(usersByEmail, today);

  // 5. Upcoming / active / cancelled appointments for the demo patient
  await seedUpcomingAndActiveHistory(usersByEmail, today, now);

  // 6. Open slots for the next 14 days
  const openSlots = await seedOpenSlots(approvedDoctors, today, now);

  // 7. Testimonials + platform stats singleton
  await seedTestimonials();
  await seedPlatformStats();

  // 8. Recompute doctor ratings from reviews
  await recomputeDoctorRatings();

  // 9. Summary
  const [
    departmentCount,
    testimonialCount,
    appointmentCount,
    slotCount,
    paymentCount,
    reviewCount,
  ] = await Promise.all([
    Department.countDocuments({ isActive: true }),
    Testimonial.countDocuments({ isFeatured: true }),
    Appointment.countDocuments({}),
    Slot.countDocuments({}),
    Payment.countDocuments({}),
    Review.countDocuments({}),
  ]);

  console.log("");
  console.log("Vonmed demo seed complete.");
  console.log("---------------------------------------------");
  console.log(`  Departments (active):       ${departmentCount}`);
  console.log(`  Approved doctors:           ${approvedDoctors.length}`);
  console.log(`  Pending doctor applications:${String(pendingDoctors.length).padStart(3)}`);
  console.log(`  Patients (incl. demo):      ${1 + SUPPORT_PATIENTS.length}`);
  console.log(`  Total slots:                ${slotCount} (open generated: ${openSlots})`);
  console.log(`  Appointments:               ${appointmentCount}`);
  console.log(`  Payments:                   ${paymentCount}`);
  console.log(`  Reviews:                    ${reviewCount}`);
  console.log(`  Featured testimonials:      ${testimonialCount}`);
  console.log("---------------------------------------------");
  console.log("Demo credentials:");
  console.log(`  Admin:             ${env.ADMIN_EMAIL} / ${env.ADMIN_PASSWORD}`);
  console.log(`  Doctor / Operator: ${DEMO_DOCTOR_EMAIL} / ${DEMO_DOCTOR_PASSWORD}`);
  console.log(`  Patient:           ${DEMO_PATIENT_EMAIL} / ${DEMO_PATIENT_PASSWORD}`);
  console.log("---------------------------------------------");
  console.log("");
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");

  if (env.IS_PRODUCTION && !force) {
    console.error(
      "Refusing to run the destructive demo seed in production without --force.\n" +
        "Re-run with: npm run seed -- --force"
    );
    process.exitCode = 1;
    return;
  }

  await connectDB();
  try {
    await runSeed();
  } finally {
    await disconnectDB();
  }
}

main().catch((error: unknown) => {
  console.error(
    `[vonmed] Seed failed: ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
});
