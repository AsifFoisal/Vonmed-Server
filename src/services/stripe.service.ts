import Stripe from "stripe";
import { env } from "../config/env";

const STRIPE_MIN_USD_CENTS = 50;
const STRIPE_METADATA_KEYS = {
  paymentId: "paymentId",
  appointmentId: "appointmentId",
  transactionId: "transactionId",
  bookingRef: "bookingRef",
} as const;

let stripeClient: Stripe | null = null;

function getStripe(): Stripe {
  if (!env.STRIPE_CONFIGURED) {
    throw new Error("Stripe credentials are not configured.");
  }
  if (!stripeClient) {
    stripeClient = new Stripe(env.STRIPE_SECRET_KEY, {
      maxNetworkRetries: 2,
    });
  }
  return stripeClient;
}

export interface StripeCharge {
  currency: "usd";
  /** Amount in the smallest currency unit (cents for USD). */
  amount: number;
}

/**
 * Stripe does not support BDT as a presentment currency. Consultation fees are
 * stored in BDT and converted to USD using STRIPE_BDT_PER_USD (default 120).
 * Stripe's minimum USD charge is $0.50, so tiny conversions are floored.
 */
export function computeStripeCharge(amountBdt: number): StripeCharge {
  const usd = amountBdt / env.STRIPE_BDT_PER_USD;
  return {
    currency: "usd",
    amount: Math.max(STRIPE_MIN_USD_CENTS, Math.round(usd * 100)),
  };
}

export interface StripeRevenueSummary {
  /** Gross collected revenue in BDT, converted per successful charge. */
  totalRevenue: number;
  /** Gross collected revenue grouped by UTC calendar month (YYYY-MM). */
  revenueByMonth: { month: string; revenue: number }[];
  /** Number of successful USD charges included in the totals. */
  chargeCount: number;
}

const STRIPE_REVENUE_CACHE_MS = 10_000;
let stripeRevenueCache: {
  expiresAt: number;
  value: StripeRevenueSummary;
} | null = null;

/**
 * Pure aggregation over Stripe charges used for the admin dashboard revenue.
 *
 * Only successful, paid USD charges count. Each charge is reduced by any
 * refunded amount, converted to BDT using STRIPE_BDT_PER_USD and rounded to
 * whole taka before summing so the BDT consultation fees stay exact (e.g.
 * 667 cents -> ৳800 rather than drifting when cents are summed first).
 */
export function summarizeStripeCharges(
  charges: Stripe.Charge[]
): StripeRevenueSummary {
  let totalRevenue = 0;
  let chargeCount = 0;
  const byMonth = new Map<string, number>();

  for (const charge of charges) {
    if (!charge.paid || charge.status !== "succeeded") continue;
    if (String(charge.currency ?? "").toLowerCase() !== "usd") continue;

    const amountCents = Number(charge.amount ?? 0);
    const refundedCents = Number(charge.amount_refunded ?? 0);
    const netCents = amountCents - refundedCents;
    if (!Number.isFinite(netCents) || netCents <= 0) continue;

    const amountBdt = Math.round(
      (netCents * env.STRIPE_BDT_PER_USD) / 100
    );
    if (amountBdt <= 0) continue;

    const created = Number(charge.created ?? 0);
    if (!Number.isFinite(created) || created <= 0) continue;
    const month = new Date(created * 1000).toISOString().slice(0, 7);

    totalRevenue += amountBdt;
    chargeCount += 1;
    byMonth.set(month, (byMonth.get(month) ?? 0) + amountBdt);
  }

  return {
    totalRevenue,
    revenueByMonth: [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, revenue]) => ({ month, revenue })),
    chargeCount,
  };
}

/** Drop the short revenue cache after a payment is marked paid. */
export function invalidateStripeRevenueCache(): void {
  stripeRevenueCache = null;
}

/**
 * Live Stripe-backed revenue for the admin dashboard. Paginates through all
 * successful/refunded charges on the configured account (test or live) and
 * caches the result for a short window to avoid hitting Stripe on every poll.
 * The payment flow invalidates this cache as soon as a checkout is confirmed.
 */
export async function getStripeRevenueSummary(): Promise<StripeRevenueSummary> {
  if (stripeRevenueCache && stripeRevenueCache.expiresAt > Date.now()) {
    return stripeRevenueCache.value;
  }

  const stripe = getStripe();
  const charges: Stripe.Charge[] = [];
  let startingAfter: string | undefined;

  for (;;) {
    const page = await stripe.charges.list({
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });
    charges.push(...page.data);
    if (!page.has_more || page.data.length === 0) break;
    startingAfter = page.data[page.data.length - 1].id;
  }

  const value = summarizeStripeCharges(charges);
  stripeRevenueCache = {
    expiresAt: Date.now() + STRIPE_REVENUE_CACHE_MS,
    value,
  };
  return value;
}

export interface CreateStripeCheckoutInput {
  paymentId: string;
  appointmentId: string;
  transactionId: string;
  bookingRef: string;
  amountBdt: number;
  doctorName: string;
  customerEmail?: string;
}

export interface CreateStripeCheckoutResult {
  gatewayUrl: string;
  sessionId: string;
  charge: StripeCharge;
}

/** Create a Stripe-hosted Checkout Session for a consultation fee. */
export async function createStripeCheckoutSession(
  input: CreateStripeCheckoutInput
): Promise<CreateStripeCheckoutResult> {
  const stripe = getStripe();
  const charge = computeStripeCharge(input.amountBdt);
  const metadata = {
    [STRIPE_METADATA_KEYS.paymentId]: input.paymentId,
    [STRIPE_METADATA_KEYS.appointmentId]: input.appointmentId,
    [STRIPE_METADATA_KEYS.transactionId]: input.transactionId,
    [STRIPE_METADATA_KEYS.bookingRef]: input.bookingRef,
  };

  // Keep `{CHECKOUT_SESSION_ID}` unencoded so Stripe substitutes the real id.
  const successUrl = `${env.primaryFrontendUrl}/payments/success?appointmentId=${encodeURIComponent(
    input.appointmentId
  )}&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${env.primaryFrontendUrl}/payments/cancel?appointmentId=${encodeURIComponent(
    input.appointmentId
  )}`;

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
    client_reference_id: input.transactionId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: charge.currency,
          unit_amount: charge.amount,
          product_data: {
            name: "Vonmed Doctor Consultation",
            description: `Consultation with ${input.doctorName} • Ref ${input.bookingRef}`,
          },
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata },
    success_url: successUrl,
    cancel_url: cancelUrl,
    integration_identifier: "vonmed_web_checkout",
  });

  if (!session.url) {
    throw new Error("Stripe Checkout Session did not return a redirect URL.");
  }

  return {
    gatewayUrl: session.url,
    sessionId: session.id,
    charge,
  };
}

/** Retrieve a Checkout Session so success/webhook flows never trust the client. */
export async function retrieveStripeCheckoutSession(
  sessionId: string
): Promise<Stripe.Checkout.Session> {
  return getStripe().checkout.sessions.retrieve(sessionId);
}

/** Expire an open Checkout Session before replacing it with a new one. */
export async function expireStripeCheckoutSession(
  sessionId: string
): Promise<Stripe.Checkout.Session> {
  return getStripe().checkout.sessions.expire(sessionId);
}

/** Verify the Stripe-Signature header and parse the webhook event. */
export function constructStripeWebhookEvent(
  payload: Buffer,
  signature: string
): Stripe.Event {
  if (!env.STRIPE_WEBHOOK_CONFIGURED) {
    throw new Error("Stripe webhook secret is not configured.");
  }
  return getStripe().webhooks.constructEvent(
    payload,
    signature,
    env.STRIPE_WEBHOOK_SECRET
  );
}

/**
 * Whitelisted, non-sensitive subset of a Checkout Session stored on the
 * Payment record. Never persists secrets or raw gateway payloads.
 */
export function cleanStripeSession(
  session: Stripe.Checkout.Session
): Record<string, unknown> {
  const paymentIntent =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id;

  const clean: Record<string, unknown> = {
    session_id: session.id,
    object: "checkout.session",
    status: session.status ?? "",
    payment_status: session.payment_status ?? "",
    amount_total: session.amount_total ?? 0,
    amount_subtotal: session.amount_subtotal ?? 0,
    currency: String(session.currency ?? "").toLowerCase(),
    mode: session.mode ?? "",
    client_reference_id: session.client_reference_id ?? "",
    livemode: Boolean(session.livemode),
    created: session.created ?? 0,
  };

  if (paymentIntent) clean.payment_intent = paymentIntent;
  if (session.customer_email) clean.customer_email = session.customer_email;
  if (session.customer_details?.email) {
    clean.customer_email = session.customer_email ?? session.customer_details.email;
  }
  if (session.expires_at) clean.expires_at = session.expires_at;

  return clean;
}

export function getStripePaymentIntentId(
  session: Stripe.Checkout.Session
): string | undefined {
  return typeof session.payment_intent === "string"
    ? session.payment_intent
    : session.payment_intent?.id;
}
