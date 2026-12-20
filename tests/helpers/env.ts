/**
 * Deterministic test environment. Imported before any env-dependent module.
 * These are dummy values used only by the automated test suite.
 */
process.env.NODE_ENV = "test";
process.env.PORT = "5000";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/vonmed_test";
process.env.JWT_SECRET = "test-only-jwt-secret-please-change-1234567890";
process.env.JWT_EXPIRES_IN = "7d";
process.env.FRONTEND_URL = "http://localhost:3000,https://vonmed.test";
process.env.BACKEND_URL = "http://localhost:5000";
process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.GEMINI_MODEL = "gemini-2.0-flash";
process.env.IMGBB_API_KEY = "test-imgbb-key";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy_key_for_tests";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_dummy_secret_for_tests";
process.env.STRIPE_BDT_PER_USD = "120";
process.env.ADMIN_NAME = "Vonmed Admin";
process.env.ADMIN_EMAIL = "admin@vonmed.com";
process.env.ADMIN_PASSWORD = "Admin@1234";
