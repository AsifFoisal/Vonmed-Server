import "../helpers/env";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";

let server: http.Server;
let baseUrl = "";

test.before(async () => {
  const { default: app } = await import("../../src/app");
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

async function jsonRequest(
  path: string,
  init?: RequestInit
): Promise<{ status: number; body: any; headers: Headers }> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? await response.json()
    : await response.text();
  return { status: response.status, body, headers: response.headers };
}

test("GET /api/health is public and returns the required envelope", async () => {
  const { status, body } = await jsonRequest("/api/health");
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.status, "ok");
  assert.equal(typeof body.data.uptime, "number");
});

test("unknown routes return the JSON 404 envelope with method and URL", async () => {
  const { status, body } = await jsonRequest("/api/not-a-real-route");
  assert.equal(status, 404);
  assert.deepEqual(body, {
    success: false,
    message: "Route not found: GET /api/not-a-real-route",
  });
});

test("CORS echoes allowlisted origins and omits headers for others", async () => {
  const allowed = await jsonRequest("/api/health", {
    headers: { Origin: "http://localhost:3000" },
  });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:3000");

  const secondAllowed = await jsonRequest("/api/health", {
    headers: { Origin: "https://vonmed.test" },
  });
  assert.equal(secondAllowed.headers.get("access-control-allow-origin"), "https://vonmed.test");

  const disallowed = await jsonRequest("/api/health", {
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(disallowed.headers.get("access-control-allow-origin"), null);
});

test("protected routes reject missing or malformed Bearer tokens with 401", async () => {
  const missing = await jsonRequest("/api/users/me");
  assert.equal(missing.status, 401);
  assert.equal(missing.body.success, false);

  const malformed = await jsonRequest("/api/users/me", {
    headers: { Authorization: "Bearer not-a-real-token" },
  });
  assert.equal(malformed.status, 401);
  assert.equal(malformed.body.success, false);
  assert.ok(malformed.body.message.length > 0);

  const uploads = await jsonRequest("/api/uploads", { method: "POST" });
  assert.equal(uploads.status, 401);
});

test("Zod validation failures return 400 with field errors before hitting the DB", async () => {
  const register = await jsonRequest("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "A", email: "not-an-email", password: "weak" }),
  });
  assert.equal(register.status, 400);
  assert.equal(register.body.success, false);
  assert.ok(Array.isArray(register.body.errors));
  const paths = register.body.errors.map((error: { path: string }) => error.path);
  assert.ok(paths.includes("name"));
  assert.ok(paths.includes("email"));
  assert.ok(paths.includes("password"));

  const doctorId = await jsonRequest("/api/doctors/not-an-objectid");
  assert.equal(doctorId.status, 400);
  assert.equal(doctorId.body.success, false);

  const contact = await jsonRequest("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(contact.status, 400);
  assert.ok(Array.isArray(contact.body.errors));
});

test("POST /api/ai/chat validates messages before any model or DB access", async () => {
  const empty = await jsonRequest("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [] }),
  });
  assert.equal(empty.status, 400);
  assert.ok(empty.body.errors.some((error: { path: string }) => error.path === "messages"));

  const wrongLast = await jsonRequest("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [
        { role: "user", content: "Hello" },
        { role: "assistant", content: "Hi there" },
      ],
    }),
  });
  assert.equal(wrongLast.status, 400);
  assert.match(wrongLast.body.message, /last message must be from the user/i);
});

test("Stripe webhook and payment confirm endpoints reject malformed requests", async () => {
  const missingSignature = await jsonRequest("/api/payments/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(missingSignature.status, 400);
  assert.equal(missingSignature.body.success, false);

  const invalidSignature = await jsonRequest("/api/payments/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "stripe-signature": "t=1,v1=invalid",
    },
    body: "{}",
  });
  assert.equal(invalidSignature.status, 400);
  assert.equal(invalidSignature.body.success, false);

  const missingSession = await jsonRequest("/api/payments/confirm", {
    method: "POST",
  });
  assert.equal(missingSession.status, 401);
  assert.equal(missingSession.body.success, false);
});

test("public signup avatar endpoint validates image uploads without auth", async () => {
  const missing = await jsonRequest("/api/uploads/signup-avatar", { method: "POST" });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.success, false);

  const form = new FormData();
  form.append(
    "image",
    new Blob(["not really an image"], { type: "image/png" }),
    "bad.png"
  );
  const invalid = await jsonRequest("/api/uploads/signup-avatar", {
    method: "POST",
    body: form,
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.success, false);
  assert.match(invalid.body.message, /not a valid/i);

  const authedMissing = await jsonRequest("/api/uploads", { method: "POST" });
  assert.equal(authedMissing.status, 401);
});

test("malformed JSON and oversized bodies return clean 400/413 envelopes", async () => {
  const malformed = await jsonRequest("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not valid json",
  });
  assert.equal(malformed.status, 400);
  assert.deepEqual(malformed.body, {
    success: false,
    message: "Invalid JSON payload.",
  });

  const oversized = await jsonRequest("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "x".repeat(1_100_000) }),
  });
  assert.equal(oversized.status, 413);
  assert.equal(oversized.body.success, false);
  assert.match(oversized.body.message, /too large/i);
});

test("each seeded doctor has an individual bundled certificate PNG", async () => {
  const licenseNumbers = [
    "BMDC-A-27455",
    "BMDC-A-29874",
    "BMDC-A-33418",
    "BMDC-A-38940",
    "BMDC-A-41126",
    "BMDC-A-45123",
    "BMDC-A-51207",
    "BMDC-A-54882",
    "BMDC-A-57730",
    "BMDC-A-58903",
    "BMDC-A-60117",
    "BMDC-A-62341",
    "BMDC-A-78231",
    "BMDC-A-81456",
    "BMDC-A-84977",
  ];
  const hashes = new Set<string>();

  for (const licenseNumber of licenseNumbers) {
    const file = `license-${licenseNumber.toLowerCase()}.png`;
    const response = await fetch(`${baseUrl}/licenses/${file}`);
    assert.equal(response.status, 200, file);
    assert.match(response.headers.get("content-type") ?? "", /image\/png/);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(
      bytes.subarray(0, 8).toString("hex"),
      "89504e470d0a1a0a",
      file
    );
    hashes.add(createHash("sha256").update(bytes).digest("hex"));
  }

  assert.equal(hashes.size, 15, "every doctor certificate image should be unique");

  const oldShared = await fetch(`${baseUrl}/licenses/sample-license-1.png`);
  assert.equal(oldShared.status, 404);
});
