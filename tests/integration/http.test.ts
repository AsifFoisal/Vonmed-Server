import "../helpers/env";
import test from "node:test";
import assert from "node:assert/strict";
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

test("payment callback validation rejects payloads without tran_id", async () => {
  const { status, body } = await jsonRequest("/api/payments/success", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "val_id=123&amount=1500",
  });
  assert.equal(status, 400);
  assert.equal(body.success, false);
  assert.ok(body.errors.some((error: { path: string }) => error.path === "tran_id"));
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

test("bundled sample licence PDFs are served for seeded doctor profiles", async () => {
  const response = await fetch(`${baseUrl}/licenses/sample-license-1.pdf`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/pdf/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 4).toString("utf8"), "%PDF");
});
