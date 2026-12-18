import axios from "axios";
import { env } from "../config/env";

const SANDBOX_BASE_URL = "https://sandbox.sslcommerz.com";
const LIVE_BASE_URL = "https://securepay.sslcommerz.com";

function gatewayBaseUrl(): string {
  return env.SSLCZ_IS_SANDBOX ? SANDBOX_BASE_URL : LIVE_BASE_URL;
}

function requireCredentials(): void {
  if (!env.SSLCZ_CONFIGURED) {
    throw new Error("SSLCommerz credentials are not configured.");
  }
}

export interface CreateGatewaySessionInput {
  amount: number;
  transactionId: string;
  bookingRef: string;
  appointmentId: string;
  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
  };
}

export interface CreateGatewaySessionResult {
  gatewayUrl: string;
  sessionKey?: string;
}

/**
 * Create an SSLCommerz hosted-checkout session.
 *
 * Credentials are read from validated environment config and sent only to
 * SSLCommerz. Errors never include the request payload so store credentials
 * can never leak into logs or API responses.
 */
export async function createSslcommerzSession(
  input: CreateGatewaySessionInput
): Promise<CreateGatewaySessionResult> {
  requireCredentials();

  const form = new URLSearchParams();
  form.set("store_id", env.SSLCZ_STORE_ID);
  form.set("store_passwd", env.SSLCZ_STORE_PASSWORD);
  form.set("total_amount", String(input.amount));
  form.set("currency", "BDT");
  form.set("tran_id", input.transactionId);

  // All gateway callbacks point at this API; each handler redirects the
  // browser to FRONTEND_URL when it is done.
  form.set("success_url", `${env.BACKEND_URL}/api/payments/success`);
  form.set("fail_url", `${env.BACKEND_URL}/api/payments/fail`);
  form.set("cancel_url", `${env.BACKEND_URL}/api/payments/cancel`);
  form.set("ipn_url", `${env.BACKEND_URL}/api/payments/ipn`);

  // Product / customer information required by SSLCommerz v4.
  form.set("product_name", "Vonmed Doctor Consultation");
  form.set("product_category", "Healthcare");
  form.set("product_profile", "general");
  form.set("shipping_method", "NO");
  form.set("cus_name", input.customer.name.slice(0, 100));
  form.set("cus_email", input.customer.email.slice(0, 100));
  form.set("cus_add1", input.customer.address.slice(0, 100));
  form.set("cus_city", input.customer.city.slice(0, 60));
  form.set("cus_state", input.customer.city.slice(0, 60));
  form.set("cus_postcode", "1000");
  form.set("cus_country", "Bangladesh");
  form.set("cus_phone", input.customer.phone.slice(0, 30));
  form.set("num_of_item", "1");

  // Correlate callbacks with our own records (never trusted for pricing).
  form.set("value_a", input.appointmentId);
  form.set("value_b", input.bookingRef);

  const response = await axios.post(
    `${gatewayBaseUrl()}/gwprocess/v4/api.php`,
    form.toString(),
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 20_000,
    }
  );

  const data = response.data as Record<string, unknown> | null;
  const gatewayUrl =
    data && typeof data.GatewayPageURL === "string" ? data.GatewayPageURL : "";
  const status =
    data && typeof data.status === "string" ? data.status.toUpperCase() : "";

  if (!gatewayUrl || (status && status !== "SUCCESS")) {
    throw new Error("SSLCommerz session was not created.");
  }

  return {
    gatewayUrl,
    ...(data && typeof data.sessionkey === "string"
      ? { sessionKey: data.sessionkey }
      : {}),
  };
}

/**
 * Server-side transaction validation using SSLCommerz's validator API.
 * Returns the raw validation object (never persisted verbatim — callers
 * whitelist fields before storing).
 */
export async function validateSslcommerzTransaction(
  valId: string
): Promise<Record<string, unknown>> {
  requireCredentials();

  const response = await axios.get(
    `${gatewayBaseUrl()}/validator/api/validationserverAPI.php`,
    {
      params: {
        val_id: valId,
        store_id: env.SSLCZ_STORE_ID,
        store_passwd: env.SSLCZ_STORE_PASSWORD,
        format: "json",
      },
      timeout: 20_000,
    }
  );

  const data = response.data as unknown;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Unexpected SSLCommerz validation response.");
  }
  return data as Record<string, unknown>;
}
