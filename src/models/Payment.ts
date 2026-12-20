import mongoose, { Schema, type Model, type Types } from "mongoose";
import {
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  type PaymentProvider,
  type PaymentStatus,
} from "../types/domain";

export interface IPayment {
  appointmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  amount: number;
  currency: "BDT";
  provider: PaymentProvider;
  /** Unique Vonmed transaction reference (also Stripe `client_reference_id`). */
  transactionId: string;
  /** Unique Vonmed booking reference (e.g. VM-20260214-8F3K). */
  bookingRef: string;
  /** Stripe Checkout Session id (`cs_...`). */
  stripeSessionId?: string;
  /** Stripe PaymentIntent id (`pi_...`) stored after payment completes. */
  stripePaymentIntentId?: string;
  /** Amount in the smallest Stripe currency unit (cents for USD). */
  chargeAmount?: number;
  /** Lowercase Stripe presentment currency (e.g. `usd`). */
  chargeCurrency?: string;
  /** Legacy SSLCommerz `val_id` kept for historical records only. */
  valId?: string;
  status: PaymentStatus;
  /** Cleaned, whitelisted gateway payload — never raw secrets. */
  gatewayResponse?: Record<string, unknown>;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ["BDT"], default: "BDT" },
    provider: { type: String, enum: PAYMENT_PROVIDERS, default: "stripe" },
    transactionId: { type: String, required: true, unique: true, trim: true },
    bookingRef: { type: String, required: true, unique: true, trim: true },
    stripeSessionId: { type: String, trim: true, sparse: true },
    stripePaymentIntentId: { type: String, trim: true, sparse: true },
    chargeAmount: { type: Number, min: 1 },
    chargeCurrency: { type: String, trim: true, lowercase: true },
    valId: { type: String, trim: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: "pending", index: true },
    gatewayResponse: { type: Schema.Types.Mixed, default: undefined },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

paymentSchema.index({ appointmentId: 1 });
paymentSchema.index({ patientId: 1, createdAt: -1 });
paymentSchema.index({ doctorId: 1, status: 1, paidAt: -1 });

export const Payment = mongoose.model<IPayment>("Payment", paymentSchema) as Model<IPayment>;
