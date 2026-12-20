import "../helpers/env";
import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysISO,
  compareDhakaDateTime,
  dhakaNow,
  isValidDateString,
  isValidTimeString,
  timeToMinutes,
  todayDhaka,
} from "../../src/utils/dates";
import {
  escapeRegex,
  generateBookingRef,
  generateTransactionId,
  slugify,
} from "../../src/utils/ids";
import { buildPaginationMeta, skipFor } from "../../src/utils/pagination";
import { ApiError } from "../../src/utils/ApiError";

test("Dhaka date helpers use fixed UTC+06:00", () => {
  const lateUtc = new Date("2026-02-14T20:30:00.000Z");
  assert.equal(todayDhaka(lateUtc), "2026-02-15");
  assert.deepEqual(dhakaNow(lateUtc), { date: "2026-02-15", time: "02:30" });

  assert.equal(addDaysISO("2026-12-30", 3), "2027-01-02");
  assert.equal(addDaysISO("2026-03-01", -1), "2026-02-28");
  assert.equal(isValidDateString("2026-02-28"), true);
  assert.equal(isValidDateString("2026-02-30"), false);
  assert.equal(isValidDateString("14-02-2026"), false);
  assert.equal(isValidTimeString("23:59"), true);
  assert.equal(isValidTimeString("24:00"), false);
  assert.equal(timeToMinutes("09:30"), 570);

  assert.equal(compareDhakaDateTime("2026-02-15", "10:00", new Date("2026-02-15T03:59:00Z")), 1);
  assert.equal(compareDhakaDateTime("2026-02-15", "10:00", new Date("2026-02-15T04:00:00Z")), 0);
  assert.equal(compareDhakaDateTime("2026-02-15", "10:00", new Date("2026-02-15T04:01:00Z")), -1);
});

test("booking reference and transaction id follow the documented formats", () => {
  const ref = generateBookingRef(new Date("2026-02-14T10:00:00+06:00"));
  assert.match(ref, /^VM-20260214-[A-Z2-9]{4}$/);

  // 2026-02-14 23:30 UTC is already 2026-02-15 in Dhaka.
  const boundaryRef = generateBookingRef(new Date("2026-02-14T23:30:00Z"));
  assert.match(boundaryRef, /^VM-20260215-[A-Z2-9]{4}$/);

  const appointmentId = "64b7f0c2a1b2c3d4e5f60718";
  const now = new Date("2026-02-14T04:00:00Z");
  const tranId = generateTransactionId(appointmentId, now);
  assert.equal(tranId, `VM-F60718-${now.getTime()}`);
});

test("escapeRegex, slugify and pagination helpers behave defensively", () => {
  const pattern = new RegExp(escapeRegex("a.b+c(d)"), "i");
  assert.equal(pattern.test("a.b+c(d)"), true);
  assert.equal(pattern.test("axb+c(d)"), false);

  assert.equal(slugify("  General Medicine & Care  "), "general-medicine-care");
  assert.equal(slugify("Cardiology!!"), "cardiology");

  assert.deepEqual(buildPaginationMeta(2, 9, 20), {
    page: 2,
    limit: 9,
    total: 20,
    totalPages: 3,
  });
  assert.equal(skipFor(3, 10), 20);
});

test("sanitizer strips MongoDB operator and dotted keys recursively", async () => {
  const { sanitizeMongoInput } = await import("../../src/middlewares/sanitize");
  const dirty = {
    email: "user@example.com",
    $gt: "",
    "nested.key": "drop",
    profile: {
      $set: { name: "Injected" },
      "doctorProfile.verificationStatus": "approved",
      age: 30,
    },
    list: [{ $ne: null, keep: "yes" }],
  };

  const clean = sanitizeMongoInput(dirty) as Record<string, any>;
  assert.deepEqual(clean, {
    email: "user@example.com",
    profile: { age: 30 },
    list: [{ keep: "yes" }],
  });
});

test("ApiError exposes status codes and fixed copy", () => {
  const conflict = ApiError.conflict("Slot already booked.");
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.message, "Slot already booked.");
  assert.equal(ApiError.forbidden().statusCode, 403);
  assert.equal(
    ApiError.forbidden().message,
    "You do not have permission to access this resource."
  );
  const fieldError = ApiError.badRequest("Validation failed.", [
    { path: "email", message: "Invalid email" },
  ]);
  assert.equal(fieldError.errors?.[0]?.path, "email");
});

test("serializers never expose password hashes or internal gateway fields", async () => {
  const { serializeAuthUser, serializePayment, serializeSlot } = await import(
    "../../src/services/serializers"
  );

  const user = serializeAuthUser({
    _id: "64b7f0c2a1b2c3d4e5f60718",
    name: "Tanvir Ahmed",
    email: "patient@vonmed.com",
    role: "user",
    password: "$2a$12$secrethash",
    image: "",
    isSuspended: false,
    createdAt: new Date("2026-02-01T00:00:00Z"),
  }) as Record<string, unknown>;
  assert.equal("password" in user, false);
  assert.equal(user.email, "patient@vonmed.com");

  const slot = serializeSlot({
    _id: "64b7f0c2a1b2c3d4e5f60718",
    doctorId: "64b7f0c2a1b2c3d4e5f60719",
    date: "2026-02-20",
    startTime: "10:00",
    endTime: "10:30",
    fee: 1500,
    mode: "in-person",
    status: "open",
  });
  assert.equal(slot.endTime, "10:30");
  assert.equal(slot.status, "open");

  const payment = serializePayment({
    _id: "64b7f0c2a1b2c3d4e5f60720",
    transactionId: "VM-ABC123-1700000000000",
    bookingRef: "VM-20260214-8F3K",
    amount: 1500,
    currency: "BDT",
    status: "paid",
    storepass: "must-not-leak",
    gatewayResponse: { store_passwd: "must-not-leak" },
    createdAt: new Date("2026-02-14T04:00:00Z"),
  }) as unknown as Record<string, unknown>;
  assert.equal(payment.amount, 1500);
  assert.equal("gatewayResponse" in payment, false);
  assert.equal("storepass" in payment, false);
  assert.equal(JSON.stringify(payment).includes("must-not-leak"), false);
});

test("Stripe charge converts BDT fees to USD cents with minimum floor", async () => {
  const { computeStripeCharge } = await import("../../src/services/stripe.service");
  assert.deepEqual(computeStripeCharge(1500), { currency: "usd", amount: 1250 });
  assert.deepEqual(computeStripeCharge(10), { currency: "usd", amount: 50 });
});

test("Stripe revenue summary converts paid USD charges to BDT, nets refunds and groups by month", async () => {
  const { summarizeStripeCharges } = await import("../../src/services/stripe.service");
  const charge = (overrides: Record<string, unknown>) => ({
    paid: true,
    status: "succeeded",
    currency: "usd",
    amount: 1000,
    amount_refunded: 0,
    created: Date.UTC(2026, 11, 20, 12, 0) / 1000,
    ...overrides,
  });

  const summary = summarizeStripeCharges([
    charge({ amount: 1250, created: Date.UTC(2026, 11, 20, 13, 10) / 1000 }), // 1500 BDT
    charge({ amount: 1000, created: Date.UTC(2026, 11, 20, 12, 1) / 1000 }), // 1200 BDT
    charge({ amount: 667, created: Date.UTC(2026, 10, 15, 8, 0) / 1000 }), // 800.4 -> 800 BDT
    charge({
      amount: 1500,
      amount_refunded: 500,
      created: Date.UTC(2026, 9, 2, 8, 0) / 1000,
    }), // net $10 -> 1200 BDT
    charge({ paid: false }),
    charge({ status: "failed" }),
    charge({ currency: "eur" }),
    charge({ amount: 100, amount_refunded: 100 }),
  ] as unknown as Parameters<typeof summarizeStripeCharges>[0]);

  assert.equal(summary.totalRevenue, 1500 + 1200 + 800 + 1200);
  assert.equal(summary.chargeCount, 4);
  assert.deepEqual(summary.revenueByMonth, [
    { month: "2026-10", revenue: 1200 },
    { month: "2026-11", revenue: 800 },
    { month: "2026-12", revenue: 2700 },
  ]);
});

test("Stripe revenue summary is empty when there are no qualifying charges", async () => {
  const { summarizeStripeCharges } = await import("../../src/services/stripe.service");
  const summary = summarizeStripeCharges(
    [] as unknown as Parameters<typeof summarizeStripeCharges>[0]
  );
  assert.deepEqual(summary, {
    totalRevenue: 0,
    revenueByMonth: [],
    chargeCount: 0,
  });
});
