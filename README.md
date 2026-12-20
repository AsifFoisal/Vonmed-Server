# Vonmed REST API

Backend service for **Vonmed**, a Bangladesh-focused telehealth and specialist booking platform. It powers the companion Next.js client with BMDC-verified doctor discovery, slot-based appointment booking, Stripe Checkout payments, AI triage chat, PDF invoices/prescriptions, operator practice tools and an admin console API.

The server is a standalone Express + TypeScript + MongoDB repository. It contains **API code only** (no frontend pages), returns the fixed Vonmed API v1.0 envelope, keeps all secrets and business rules server-side and gets its demo content exclusively from `npm run seed`.

---

## Live deployment

| Item | Value |
| --- | --- |
| Live API base URL | `https://vonmed-server.vercel.app/api` (Vercel) |
| Health check | `https://vonmed-server.vercel.app/api/health` |
| Repository | [`AsifFoisal/Vonmed-Server`](https://github.com/AsifFoisal/Vonmed-Server) (`main` branch) |
| Companion frontend | `https://vonmed.vercel.app` · [`AsifFoisal/Vonmed`](https://github.com/AsifFoisal/Vonmed) |
| Local base URL | `http://localhost:5000/api` |

The live API runs on Vercel with its production database on MongoDB Atlas. The same repo can also be deployed to Render using the steps under [Deploying to Render](#deploying-to-render). The Vercel deployment is configured with `FRONTEND_URL=https://vonmed.vercel.app` and `BACKEND_URL=https://vonmed-server.vercel.app` (no `/api`).

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js **20+** |
| Web framework | Express **4.x** |
| Language | TypeScript (strict) |
| Database | MongoDB + Mongoose **8** |
| Validation | Zod + custom `validate(schema)` middleware |
| Auth | JWT (HS256, 7-day default) + `bcryptjs` (12 rounds) + `google-auth-library` |
| Security | `helmet`, `cors` allowlist, `express-rate-limit`, local NoSQL-injection sanitizer |
| Payments | Stripe-hosted Checkout (`stripe` Node SDK, Checkout Sessions + webhook + sync confirm) |
| AI | Google Gemini via `@google/genai` (JSON output, 30 s timeout) |
| Uploads | `multer` 2.x memory storage + server-side ImgBB upload |
| PDFs | `pdfkit` (invoices and prescriptions, generated in memory) |
| Logging | `morgan` (disabled in tests) |
| Dev/test runner | `tsx`, `node:test` |

---

## Project structure

```text
server/
|-- package.json
|-- tsconfig.json
|-- tsconfig.scripts.json
|-- vercel.json               # Vercel config (Express framework preset, region, headers)
|-- .env.example              # Template only - never commit .env
|-- public/
|   `-- licenses/             # 15 individual demo certificate PNGs (one per seeded doctor)
|-- scripts/
|   `-- seed.ts               # Idempotent demo seed
|-- src/
|   |-- app.ts                # Express app, middleware pipeline, route mounts
|   |-- server.ts             # HTTP bootstrap on 0.0.0.0:$PORT with graceful shutdown
|   |-- config/               # env.ts (boot-time validation), db.ts (connect + transactions)
|   |-- models/               # User, Department, Slot, Appointment, Payment, Review,
|   |                         # ContactTicket, SavedDoctor, Testimonial, PlatformStats
|   |-- validators/           # Zod request schemas (strip unknown keys)
|   |-- middlewares/          # auth, requireRole, validate, errorHandler, notFound,
|   |                         # rateLimits, sanitize
|   |-- controllers/          # Thin HTTP handlers
|   |-- services/             # Business logic, serializers, Stripe, Gemini, PDF, ImgBB
|   |-- routes/               # Express routers (wiring only)
|   |-- types/                # Domain constants, messages, auth/request types
|   `-- utils/                # ApiError, asyncHandler, sendResponse, dates, ids, pagination
`-- tests/
    |-- unit/                 # Validators, helpers, serializers, AI emergency/parser
    `-- integration/          # HTTP contract tests against the Express app
```

Controllers stay thin; validation lives in `validators/`, rules in `services/`, persistence in `models/`.

---

## Getting started

### Prerequisites

- Node.js **20+** and npm
- MongoDB 7+/8 (local `mongod` or a MongoDB Atlas connection string)
- Credentials for Google OAuth Web Client, Google Gemini, ImgBB and Stripe test keys (see [Environment variables](#environment-variables))

### 1. Install dependencies

```bash
cd server
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Fill every required value in `.env`. Environment variables are validated at boot; missing or malformed values stop the process with variable **names only** (values are never logged). `.env` is gitignored.

### 3. Seed the demo data

```bash
npm run seed
```

See [Seeding the database](#seeding-the-database) for what is created and how idempotency works.

### 4. Run in development

```bash
npm run dev
```

The API listens on `http://0.0.0.0:$PORT` (default `http://localhost:5000`). Verify with:

```bash
curl http://localhost:5000/api/health
# {"success":true,"data":{"status":"ok","uptime":...}}
```

### 5. Production build

```bash
npm run build
npm start
```

`npm run build` compiles `src/` to `dist/`; `npm start` runs `node dist/server.js`. The bundled licence images are served from `public/licenses` relative to the repo root, so keep `public/` alongside `dist/` when deploying.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the API with `tsx watch src/server.ts`. |
| `npm run build` | Compile TypeScript to `dist/`. |
| `npm start` | Serve the compiled build (`dist/server.js`). |
| `npm run seed` | Reset demo transactional data and seed departments, accounts, slots, appointments, payments, reviews, testimonials and stats. |
| `npm run typecheck` | Strict `tsc --noEmit` for app and scripts/tests. |
| `npm test` | Run unit and HTTP integration tests with `tsx --test` (rate limits disabled under `NODE_ENV=test`). |

---

## Environment variables

All variables are read and validated once on boot by `src/config/env.ts`. Missing required values fail fast; error messages include variable names and reasons only.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test` or `production`. Production toggles combined logs and the seed `--force` guard. |
| `PORT` | No | `5000` | HTTP port. Render injects this automatically. |
| `MONGODB_URI` | **Yes** | - | MongoDB connection string. Transactions are used when the deployment supports them (replica set/Atlas); code falls back on standalone instances. |
| `JWT_SECRET` | **Yes** | - | HS256 signing secret. Use a long random value and configure the **exact same** secret in the Next.js client middleware. |
| `JWT_EXPIRES_IN` | No | `7d` | JWT lifetime (7-day expiry contract). |
| `FRONTEND_URL` | No | `http://localhost:3000` | Comma-separated list of allowed CORS/redirect origins (no paths, no trailing slash). The first origin is used for payment/result redirects. |
| `BACKEND_URL` | No | `http://localhost:5000` | Public base URL of this API (no `/api`). Used to build seeded licence document URLs (`${BACKEND_URL}/licenses/...`). |
| `GOOGLE_CLIENT_ID` | **Yes** | - | Google OAuth Web Client ID; verified as the ID-token audience. |
| `GEMINI_API_KEY` | **Yes** | - | Server-side Gemini API key for `POST /api/ai/chat`. Never returned to clients. |
| `GEMINI_MODEL` | No | `gemini-2.0-flash` | Gemini model name. |
| `IMGBB_API_KEY` | **Yes** | - | Server-side ImgBB API key for `POST /api/uploads` and `POST /api/uploads/signup-avatar`. |
| `STRIPE_SECRET_KEY` | No | - | Stripe secret API key (`sk_test_...` or `sk_live_...`). Online payments remain unavailable (`503`) until configured. Server-only; never logged or serialized. |
| `STRIPE_WEBHOOK_SECRET` | No | - | Stripe webhook signing secret (`whsec_...`) used to verify `POST /api/payments/webhook` signatures. Without it the webhook returns `503`; the success page sync-confirm still works. |
| `STRIPE_BDT_PER_USD` | No | `120` | BDT per 1 USD used to convert consultation fees for Stripe (Stripe does not support BDT). Tune to your live exchange rate. |
| `ADMIN_NAME` | No | `Vonmed Admin` | Display name for the seeded admin account. |
| `ADMIN_EMAIL` | No | `admin@vonmed.com` | Login email for the seeded admin account. |
| `ADMIN_PASSWORD` | No | `Admin@1234` | Password for the seeded admin account (seed only). |

`.env.example` contains safe placeholders only. Never commit `.env` or put real credentials in `.env.example`.

---

## Seeding the database

```bash
npm run seed
# or, when NODE_ENV=production (mandatory because transactional demo data is reset):
npm run seed -- --force
```

Without `--force`, the seed refuses to run when `NODE_ENV=production` and exits with code 1. Outside production no flag is needed.

### What the seed creates

- **6 active departments** with descriptions and Lucide icon names:
  - Cardiology (`HeartPulse`), Neurology (`Brain`), Pediatrics (`Baby`), Dermatology (`Sparkles`), Orthopedics (`Bone`), General Medicine (`Stethoscope`)
- **Accounts**
  - Admin from `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD`
  - **12 approved doctors** (2 per department) across Dhaka, Chattogram, Sylhet, Khulna and Rajshahi, with BMDC licence numbers, clinics, fees ৳800-৳3000, 6-22 years experience, bios, treated conditions and a mix of verified badges. The first is the demo operator **Dr. Farhana Rahman** (Cardiology, Square Hospital, Dhaka, 14 years, fee ৳1500, verified badge).
  - **3 pending doctor applications** with `licenseNumber`, `clinicName` and a `licenseDocumentUrl` pointing to their own bundled certificate image at `public/licenses/license-bmdc-a-<number>.png`, served at `${BACKEND_URL}/licenses/...` so admin verification cards render an inline preview. Every approved doctor also has their own matching certificate image.
  - **5 patients**: the demo patient **Tanvir Ahmed** plus 4 supporting patients for realistic history and reviews.
- **Slots** for every approved doctor across the next 14 days (today through today + 13), skipping Friday and Saturday (Bangladesh weekend), with non-overlapping 30-minute times and mixed `in-person` / `online` modes.
- **Completed consultation history** for every approved doctor (past 5-30 days) with paid payments, `attendance: "present"`, realistic prescriptions on selected visits and 4-5 star reviews. Doctor `ratingAvg` / `ratingCount` are recomputed from these reviews.
- **Demo patient appointments covering every status**
  - `completed` past visits (incl. Dr. Farhana Rahman, Dr. Shahriar Kabir, Dr. Tanzila Akter, Dr. Kamrul Islam)
  - `confirmed` + `paid` upcoming visit with Dr. Farhana Rahman (+2 days, in-person)
  - `pending` + `unpaid` upcoming visit with Dr. Nusrat Jahan Chowdhury (+3 days, online)
  - `in-progress` + `paid` consultation today with Dr. Kamrul Islam (attendance present)
  - `cancelled` future visit with Dr. Tanzila Akter (`cancelledByRole: "user"`, slot released back to `open`)
- **Payments** with realistic `VM-YYYYMMDD-XXXX` booking references, unique transaction IDs and clean gateway snapshots for paid/pending/cancelled states.
- **6 featured testimonials** and the **PlatformStats** singleton (`baseConsultations: 12480`, `baseSatisfaction: 98.4`).

### Idempotency and resets

- Departments, users and platform stats are upserted by stable keys (slug / email / `key: "platform"`), so re-running keeps account IDs stable.
- Transactions are deterministic demo fixtures regenerated on each run: `Review`, `Payment`, `Appointment` and `Slot` are cleared, and testimonials are replaced. User-created contact tickets and saved doctors are left untouched.
- Seeded users' passwords are hashed with bcrypt (12 rounds) even on upsert so credentials always work after a re-seed.
- The script prints a summary and the demo credentials when it finishes.

> The seed derives each doctor's certificate URL from `licenseNumber` (`public/licenses/license-bmdc-a-<number>.png`, all 15 committed) and expects `BACKEND_URL` to be the URL clients can reach, so admin licence previews display and open correctly.

---

## Test accounts

All demo accounts are created by `npm run seed`.

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| Admin | `admin@vonmed.com` | `Admin@1234` | Values come from `ADMIN_*` env variables. |
| Doctor / Operator | `operator@vonmed.com` | `Doctor@1234` | Dr. Farhana Rahman, Cardiology, approved, verified badge. |
| Patient | `patient@vonmed.com` | `Patient@1234` | Tanvir Ahmed, Dhaka; owns appointments in every status. |

Additional seeded accounts (same passwords as their role):

- Other approved doctors: `imran.khan@vonmed.com`, `nusrat.chowdhury@vonmed.com`, `shahriar.kabir@vonmed.com`, `sabrina.ahmed@vonmed.com`, `mahmudul.hasan@vonmed.com`, `tanzila.akter@vonmed.com`, `rezaul.karim@vonmed.com`, `arif.sarker@vonmed.com`, `mitu.chowdhury@vonmed.com`, `kamrul.islam@vonmed.com`, `sadia.sultana@vonmed.com` - password `Doctor@1234`.
- Pending doctor applicants: `rafiqul.islam@vonmed.com`, `farzana.yasmin@vonmed.com`, `tanjir.hossain@vonmed.com` - password `Doctor@1234`.
- Supporting patients: `ayesha.siddika@vonmed.com`, `rafiul.hasan@vonmed.com`, `sumaiya.akter@vonmed.com`, `mehedi.hasan@vonmed.com` - password `Patient@1234`.

---

## API reference

### Conventions

- **Base URL:** `http://localhost:5000/api` locally; `https://vonmed-server.vercel.app/api` in production (Render deployments use `https://<service>.onrender.com/api`).
- **Success envelope:** `{ "success": true, "data": ... }` (optional `"message"`). The client unwraps `.data`.
- **Error envelope:** `{ "success": false, "message": "...", "errors"?: [{ "path": "...", "message": "..." }] }`.
- **Auth:** `Authorization: Bearer <jwt>` (HS256, 7-day expiry). Tokens are never stored in cookies by this API.
- **Roles:** `user` (patient), `operator` (doctor) and `admin`. `requireRole` returns `403` with `"You do not have permission to access this resource."`; suspended accounts get `403` with `"Your account has been suspended. Please contact support."`.
- **Common status codes:** `400` validation error, `401` missing/invalid token or credentials, `403` role/suspension/ownership denial, `404` missing resource, `409` duplicate/conflict/illegal state transition, `429` rate limited, `502`/`503` upstream gateway/AI/service failure.
- **Rate limits (per IP, 15 min):** global `300` on `/api` (health check is exempt), auth `20`, AI chat `30`. Disabled only when `NODE_ENV=test`.
- **Body limit:** 1 MB JSON/urlencoded; multipart uploads accept a single `image` up to 5 MB.
- **Input safety:** Zod schemas strip unknown keys; a recursive sanitizer removes `$`-prefixed and dotted keys from request payloads before handlers run.

### The four challenges at a glance

| Challenge | Endpoint(s) | Implementation highlight |
| --- | --- | --- |
| **Challenge 1** - Operator practice analytics | `GET /api/analytics/operator` | Self-scoped MongoDB aggregation pipelines (`$match`, `$group`, `$project`, `$dateFromString`) for summary, monthly revenue, live ratings and latest 5 paid payments. |
| **Challenge 2** - Conflict-free appointment booking | `POST /api/appointments` (with `/api/slots` management) | Atomic `open -> booked` slot claim with transaction support and standalone fallback; `409` on double-booking; fee/doctor/date derived server-side; slot overlap checks for operators. |
| **Challenge 3** - Stripe payment flow | `POST /api/payments/init`, `POST /api/payments/confirm`, `POST /api/payments/webhook` | Stripe-hosted Checkout Session created from the server-side fee with metadata; signature-verified webhook and authenticated sync-confirm validate payment status, metadata, amount and currency before idempotent paid/confirmed transitions. |
| **Challenge 4** - Doctor search & discovery | `GET /api/doctors` (plus `/api/doctors/featured`, `/api/doctors/:id`, `/api/doctors/:id/slots`) | Compound `$and` filtering (search, department slug, location, fee range, verified badge), whitelisted sort keys (`rating`, `fee_asc`, `fee_desc`, `experience`) and pagination. |

### Public endpoints

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness check: `{ status: "ok", uptime }`. Exempt from rate limiting. |
| `GET` | `/api/departments` | Public (optional admin token) | Active departments sorted for the directory. An admin Bearer token also receives inactive departments. |
| `GET` | `/api/doctors` | Public | **Challenge 4** - approved, unsuspended doctor search with compound filtering, whitelisted sorting and pagination. |
| `GET` | `/api/doctors/featured` | Public | Approved doctors carrying the verified badge, sorted by rating (`limit` 1-12, default 6). |
| `GET` | `/api/doctors/:id` | Public | Approved doctor profile (card fields, bio, verification status) plus the latest 5 patient reviews. |
| `GET` | `/api/doctors/:id/slots` | Public | Open, not-yet-started slots for an approved doctor; optional `date=YYYY-MM-DD`. Without `date`, covers today through today + 13. |
| `GET` | `/api/stats/public` | Public | Landing stats: live doctor/patient/completed/city/department counts merged with platform baselines. |
| `GET` | `/api/testimonials` | Public | Featured testimonials (`limit` 1-12, default 8). |
| `POST` | `/api/contact` | Public | Validated support ticket (`name`, `email`, `phone?`, `subject`, `message`) stored as `new`. |
| `POST` | `/api/ai/chat` | Public (30/15 min) | Vonmed AI triage chat (see [AI chat](#ai-chat)). |
| `GET` | `/licenses/:file` | Public static | Individual bundled sample licence PNG images for seeded doctors (named after each BMDC number). Outside `/api`. |

**Challenge 4 - doctor search (`GET /api/doctors`)** - only `role: "operator"` accounts that are not suspended and have `verificationStatus: "approved"` are exposed. Query parameters:

| Parameter | Values | Notes |
| --- | --- | --- |
| `search` | string (max 100) | Case-insensitive escaped regex over doctor name, clinic name, conditions treated and department names. |
| `department` | slug, e.g. `cardiology` | Lowercased and matched against the department slug; an unknown slug returns an empty list. |
| `location` | string (max 100) | Case-insensitive regex matching the doctor's `location` or clinic name. |
| `minFee` / `maxFee` | number >= 0 | Inclusive fee bounds. |
| `verified` | `true` / `false` | `true` restricts results to the admin-granted verified badge. |
| `sort` | `rating` (default) / `fee_asc` / `fee_desc` / `experience` | Whitelisted sort keys only; invalid values return 400. |
| `page` / `limit` | int >= 1 / 1-24 (default 9) | Returns `{ doctors, meta: { page, limit, total, totalPages } }`. |

### Auth & user endpoints

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public (20/15 min) | Register as `user` or `operator` (never `admin`); returns `{ token, user }`. |
| `POST` | `/api/auth/login` | Public (20/15 min) | Email/password login; `401` `"Invalid email or password"`. |
| `POST` | `/api/auth/google` | Public (20/15 min) | Verify Google ID token (`credential`, optional register `role`); returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Authenticated | Current user, with populated doctor department for operators. |
| `PATCH` | `/api/users/me` | Authenticated | Update name, phone, bio, location, avatar URL and (for operators) doctor profile fields. |
| `PATCH` | `/api/users/me/password` | Authenticated | Verify `currentPassword`, set `newPassword`. |
| `POST` | `/api/uploads` | Authenticated | Multipart `image` (JPG/PNG/WebP <= 5 MB, magic-byte checked) uploaded to ImgBB; returns `{ url, thumb? }` (`201`). |
| `POST` | `/api/uploads/signup-avatar` | Public (rate limited: 20/15 min/IP) | Sign-up profile photo upload to ImgBB with the same validation; returns `{ url, thumb? }` (`201`). The returned URL is submitted as the optional `image` field of `POST /api/auth/register`. |

### Patient endpoints

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/appointments` | `user` | **Challenge 2** - book an open, future slot (`slotId`, optional `symptoms`); doctor, fee, date and mode are derived from the slot, never the client. Returns `{ appointment }`. |
| `GET` | `/api/appointments/mine` | `user` | Own appointments; filter by `status` (`pending`, `confirmed`, `in-progress`, `completed`, `cancelled`, `upcoming`), `date`, paginated. |
| `GET` | `/api/appointments/:id` | Owner / doctor / admin | Appointment detail with doctor, patient, payment and prescription. Operators and admins also get up to 5 earlier appointments for the same patient in `patientHistory`. |
| `PATCH` | `/api/appointments/:id/cancel` | `user` (owner) | Cancel an own **pending** appointment (`reason` optional, max 300 chars); non-pending -> `409`. A future slot is released back to `open` and pending payment attempts are voided. |
| `POST` | `/api/reviews` | `user` (owner) | Review a completed consultation once (`appointmentId`, whole `rating` 1-5, `comment`); recomputes doctor rating and returns `{ review }`. Duplicate -> `409` `"You have already reviewed this consultation."` |
| `GET` | `/api/saved-doctors` | `user` | Saved doctors for the current patient. |
| `POST` | `/api/saved-doctors` | `user` | Save an approved, visible doctor (`doctorId`) and return `{ saved: true }`; duplicate or invalid doctor -> `409`. |
| `DELETE` | `/api/saved-doctors/:doctorId` | `user` | Remove a saved doctor and return `{ saved: false }`. |
| `GET` | `/api/payments/mine` | `user` | Own payment attempts/history. |
| `POST` | `/api/payments/init` | `user` (owner) | **Challenge 3** - create/refresh the pending payment for an unpaid appointment and return `{ gatewayUrl }` (Stripe-hosted Checkout URL). |
| `POST` | `/api/payments/confirm` | `user` (owner) | Sync-confirm a Stripe Checkout Session after redirect (`{ sessionId }`); retrieves the Session from Stripe, verifies it and returns `{ outcome, appointmentId, tranId }`. |
| `POST` | `/api/payments/webhook` | Stripe signature | Stripe server-to-server notification (raw JSON body, verified with `STRIPE_WEBHOOK_SECRET`). Fulfils `checkout.session.completed` / `async_payment_succeeded`; marks pending attempts failed on `async_payment_failed` / `expired`. |
| `GET` | `/api/appointments/:id/invoice` | Owner / doctor / admin | Download PDF invoice (unpaid attempts carry a watermark). |
| `GET` | `/api/appointments/:id/prescription.pdf` | Owner / doctor / admin | Download prescription PDF once issued; signed `"Digitally issued via Vonmed"`. |

**Challenge 2 - booking without double-booking** - `POST /api/appointments` atomically claims the slot (`open -> booked`) using a conditional update inside a transaction when MongoDB supports it (with a safe standalone fallback). Concurrent attempts on the same slot lose the race and receive `409` `"This time slot has already been booked. Please choose another slot."`. Booking creates a `pending`/`unpaid` appointment plus a `pending` payment record; the required fee and doctor identity come from the slot/doctor documents. Operator schedule writes reject overlaps with `409` `"You already have a consultation slot overlapping this time."`.

### Operator (doctor) endpoints

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/slots` | `operator` | Create a slot (`date`, `startTime`, `endTime`, `fee`, `mode`); doctor identity is taken from the token. |
| `GET` | `/api/slots/mine` | `operator` | Own slots with optional `from` / `to` date range. |
| `PATCH` | `/api/slots/:id` | `operator` (owner) | Edit an **open** slot (non-open -> `409`); merged timing, overlap and ownership checks apply. |
| `DELETE` | `/api/slots/:id` | `operator` (owner) | Delete an own slot unless an active appointment (`pending`, `confirmed` or `in-progress`) still references it (`409`); returns `{ message }`. |
| `GET` | `/api/appointments/operator` | `operator` | Own patient queue with optional `date`, `status`, pagination. |
| `PATCH` | `/api/appointments/:id/status` | `operator` (owner); `admin` cancel override | Strict state machine: `confirmed -> in-progress`, `confirmed -> cancelled`, `in-progress -> completed`. Body `{ status, cancelReason?, reason? }` (`reason` accepted as an alias). Admin may only cancel an active (`pending`, `confirmed` or `in-progress`) appointment, recorded as `cancelledByRole: "admin"`. Illegal transitions return `409`; cancellations release future slots and void pending payments. |
| `PATCH` | `/api/appointments/:id/attendance` | `operator` (owner) | Mark `present` or `absent`; allowed only for `confirmed`, `in-progress` or `completed` appointments (`409` otherwise). |
| `POST` | `/api/appointments/:id/prescription` | `operator` (owner) | Create/replace the prescription (`medications[1-10]` with name/dosage/frequency/duration, optional `advice`/`notes`) for an in-progress or completed consultation. |
| `GET` | `/api/analytics/operator` | `operator` | **Challenge 1** - self-scoped practice analytics. |

**Challenge 1 - operator practice analytics (`GET /api/analytics/operator`)** - MongoDB aggregation pipelines scoped to the authenticated doctor (never a client-supplied doctor ID) return:

```jsonc
{
  "summary": {
    "totalAppointments": 0,
    "completedAppointments": 0,
    "cancelledAppointments": 0,
    "totalRevenue": 0,       // completed + paid appointment fees only
    "avgRating": 0,          // live average from Review
    "ratingCount": 0
  },
  "monthly": [{ "month": "2026-01", "appointments": 0, "revenue": 0 }],
  "recentPayments": [] // latest 5 paid payments for this doctor
}
```

Monthly rows cover completed appointments grouped by `YYYY-MM` (`$dateFromString`); ratings come from the `Review` collection; the latest 5 paid payments are populated for display.

### Admin endpoints

Every route below requires `Authorization: Bearer <admin jwt>`.

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/analytics/admin` | `admin` | Platform analytics: `summary` (approved doctors, confirmed + in-progress active appointments), `revenueByMonth`, top 6 `topDepartments` (completed consultations), `roleBreakdown`. `summary.totalRevenue` and `revenueByMonth` come from live Stripe charges (see [Stripe Checkout notes](#stripe-checkout-notes)). |
| `GET` | `/api/admin/doctors` | `admin` | Doctor applications/profiles by `status` (`pending` default, `approved`, `rejected`), `search`, pagination. |
| `PATCH` | `/api/admin/doctors/:id/verify` | `admin` | Approve or reject an operator's verification (`status`, optional `feedback`). Rejection requires `feedback` and clears the verified badge; approval clears previous feedback. Non-operator IDs -> `404`. |
| `PATCH` | `/api/admin/doctors/:id/badge` | `admin` | Toggle the verified badge (`verifiedBadge`) for approved doctors only; other statuses -> `409`. |
| `GET` | `/api/admin/users` | `admin` | List users with `role`, `search`, pagination. |
| `PATCH` | `/api/admin/users/:id/suspend` | `admin` | Suspend/restore (`isSuspended`). Cannot target self or another admin (`403`). |
| `PATCH` | `/api/admin/users/:id/role` | `admin` | Change role (`user`, `operator`, `admin`). Cannot change own role (`403`); demoting the last remaining admin -> `409`. Promoting to `operator` sets `doctorProfile.verificationStatus: "pending"` (creating a default profile if missing); demotion keeps profile data. |
| `GET` | `/api/admin/transactions` | `admin` | Payment ledger with `status`, `from`, `to`, `search`, pagination plus `summary: { totalAmount, paidAmount }` computed on the same filter. Never exposes gateway credentials. |
| `GET` | `/api/admin/appointments` | `admin` | Read-only platform appointment ledger with `status`, `date`, pagination (newest first). |
| `GET` | `/api/admin/contact-tickets` | `admin` | Contact tickets, optional `status` (`new` / `resolved`). |
| `PATCH` | `/api/admin/contact-tickets/:id` | `admin` | Set ticket status `new` or `resolved`. |
| `POST` | `/api/departments` | `admin` | Create a department (`name`, optional `slug` auto-generated from name, `icon`, `description`, `isActive`). |
| `PATCH` | `/api/departments/:id` | `admin` | Partially update a department (at least one field). |
| `DELETE` | `/api/departments/:id` | `admin` | Soft-delete by setting `isActive: false`; approved doctors are retained. |

### AI chat

`POST /api/ai/chat` is public (30 requests / 15 min / IP) and validates:

```jsonc
{
  "messages": [
    { "role": "user", "content": "I have had a dry cough for five days" }
  ]
}
```

- 1-12 messages, each `role` is `user` or `assistant`, each `content` 1-2000 characters, and the **last** message must be from the `user`.
- Active departments (name, slug, short description) are injected into a server-side system prompt; the client cannot override instructions.
- Gemini is called with JSON output mode, temperature `0.4`, a 1024-token output cap and a hard 30-second timeout. The expected strict JSON shape is `{ "reply": string, "departmentSlugs": string[], "urgency": "low" | "medium" | "high" }`, parsed defensively (fences/prose stripped, reply capped at 180 words).
- A deterministic **emergency pre-check** (chest pain/cardiac, stroke/seizure, breathing difficulty/severe bleeding/unconscious/overdose/suicidal/anaphylaxis) bypasses the model entirely and returns the 999 escalation reply with `urgency: "high"`.
- Department slugs resolve to active departments (falling back to General Medicine); up to 4 approved, verified-badge doctors matching those departments are returned sorted by rating.
- Model errors/timeouts/invalid output return a safe fallback reply (`200`, `urgency: "low"`, General Medicine). `503` is reserved for total service failure.

Response data:

```jsonc
{
  "reply": "...",
  "departments": [{ "name": "General Medicine", "slug": "general-medicine" }],
  "doctors": [], // up to 4 approved, verified-badge doctors for the suggested departments
  "urgency": "low",
  "disclaimer": "Vonmed AI provides general guidance only. It is not a diagnosis or a substitute for professional medical advice. In an emergency, call 999."
}
```

**Challenge 3 - Stripe payments** - `POST /api/payments/init` (patient owner only) rejects non-payable appointments (`409`), creates a unique transaction/booking reference, converts the server-side BDT fee to USD and creates a Stripe-hosted Checkout Session (`mode: "payment"`, `price_data` line item, `client_reference_id` + metadata carrying the payment/appointment/transaction ids, pre-filled customer email), returning `{ gatewayUrl }`. Neither the browser redirect nor webhook events are trusted on face value: `confirmPaymentFromSession` looks up the Payment by metadata/session/transaction, requires `status === "complete"` and `payment_status === "paid"`, matching metadata, and matching `amount_total` / `currency` against the stored charge before running the idempotent transaction that marks the payment paid and appoints `confirmed`. `POST /api/payments/confirm` lets the success page sync-confirm after the redirect (owner-only); `POST /api/payments/webhook` verifies the raw request with the Stripe signature and handles completion, async success/failure and expiry. Only a whitelisted subset of Session fields is stored in `gatewayResponse`; secret keys, webhook secrets and raw payloads are never returned by any API.

---

## Stripe Checkout notes

- Add your Stripe **secret key** (`sk_test_...` or `sk_live_...`) to the server `.env` as `STRIPE_SECRET_KEY`. Payments return `503` until it is configured. The **publishable key** (`pk_test_...` / `pk_live_...`) belongs in the Next.js client's `.env.local` as `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
- Stripe does not support BDT as a presentment currency, so consultation fees (stored in BDT) are converted to USD `price_data` at `STRIPE_BDT_PER_USD` (default `120`; floored at Stripe's $0.50 minimum). The charged amount/currency are stored on the Payment (`chargeAmount`, `chargeCurrency`) and verified against the Session before marking paid.
- Admin dashboard revenue (`GET /api/analytics/admin` → `summary.totalRevenue` and `revenueByMonth`) is read live from the connected Stripe account, not from seeded demo payments. It sums successful, paid USD charges net of refunds, converts each charge back to BDT at `STRIPE_BDT_PER_USD` and groups by charge creation month, so it matches Stripe's collected amount. The result is cached for 10 seconds and invalidated immediately when a Checkout Session is confirmed. The response shape is unchanged; paid Payment records are only used as a fallback in automated tests or if Stripe is not configured/unreachable.
- `FRONTEND_URL` drives browser redirects: success goes to `${FRONTEND_URL}/payments/success?appointmentId=...&session_id={CHECKOUT_SESSION_ID}`, cancel to `${FRONTEND_URL}/payments/cancel?appointmentId=...`.
- Configure a Stripe webhook endpoint pointing to `POST ${BACKEND_URL}/api/payments/webhook` (for example `https://<your-api-origin>/api/payments/webhook`) and subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`; put the signing secret in `STRIPE_WEBHOOK_SECRET`. Locally: `stripe listen --forward-to localhost:5000/api/payments/webhook`.
- The success page also calls the authenticated `POST /api/payments/confirm` sync-confirm route, so payment status updates immediately after redirect even if the webhook is delayed or not configured.
- Test the hosted page with Stripe test cards: `4242 4242 4242 4242` (succeeds), `4000 0025 0000 3155` (3DS), `4000 0000 0000 9995` (declined).
- Failed/cancelled/expired attempts mark only the pending payment attempt; the held slot stays reserved for the appointment until explicitly cancelled by the patient or operator.

---

## Deploying to Render

The repo is Render-ready as a **Web Service**:

| Setting | Value |
| --- | --- |
| Root directory | `server` |
| Runtime | Node |
| Build command | `npm install && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |

Steps:

1. Push this `server/` directory to the [`AsifFoisal/Vonmed-Server`](https://github.com/AsifFoisal/Vonmed-Server) repository (or your own Git remote).
2. In Render, choose **New -> Web Service**, connect the repository and set the root directory to `server`.
3. Build command `npm install && npm run build`, start command `npm start`, health check `/api/health`. The server already listens on `0.0.0.0:$PORT` and trusts one proxy hop (`trust proxy: 1`) for client IPs.
4. Add environment variables from the [Environment variables](#environment-variables) table. Required production notes:
   - `NODE_ENV=production` (leave `PORT` unset; Render injects it).
   - `MONGODB_URI` -> MongoDB Atlas URI; allow Render egress (or `0.0.0.0/0`) in Atlas network access.
   - `JWT_SECRET` -> long random secret, identical to the value configured in the Next.js client.
   - `FRONTEND_URL` -> deployed client origin(s), comma-separated, no trailing slash. Add localhost as an extra entry only if you need local frontend access to the deployed API.
   - `BACKEND_URL` -> `https://<your-service>.onrender.com` (no `/api`, no trailing slash) **before** seeding, so seeded licence image URLs resolve publicly.
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (and optional `STRIPE_BDT_PER_USD`); add the Gemini, ImgBB and Google client credentials.
5. Deploy, confirm `GET https://<your-service>.onrender.com/api/health` returns `{ "success": true, "data": { "status": "ok", ... } }`.
6. Open the Render Shell and run the seed once against the production database:

   ```bash
   npm run seed -- --force
   ```

   `--force` is required because `NODE_ENV=production`; the demo transactional collections are reset before regeneration. The shell prints the seeded credentials.
7. Set `NEXT_PUBLIC_API_URL` in the client deployment to the public API URL (`https://<your-service>.onrender.com/api`) and keep `FRONTEND_URL` in sync with the client origin.

Notes: Render's free tier spins down when idle, so the first request may take several seconds; use a paid instance or keep-alive ping if that matters. Bundled certificate images live in `public/licenses/` and are served by the running server; no persistent disk is required.

---

## Deploying to Vercel

The same `server/` folder also runs on Vercel as a single function using Vercel's Express framework preset (configured in `vercel.json`):

| Setting | Value |
| --- | --- |
| Root directory | `server` |
| Framework preset | Express (forced by `vercel.json`) |
| Build command | Default (`npm run build` / `tsc`) |
| Install command | `npm install --include=dev` (set by `vercel.json`) |
| Function region | `sin1` (set by `vercel.json`; change it in `regions` to match your Atlas cluster) |
| Health check path | `/api/health` |

Steps:

1. Import the [`AsifFoisal/Vonmed-Server`](https://github.com/AsifFoisal/Vonmed-Server) repository in Vercel with **Root Directory** set to `server` (the production project is already deployed this way).
2. Add the variables from the [Environment variables](#environment-variables) table in **Project Settings -> Environment Variables**:
   - `MONGODB_URI` -> MongoDB Atlas URI (allow Vercel egress, or `0.0.0.0/0`, in Atlas network access).
   - `BACKEND_URL` -> `https://<your-project>.vercel.app` (no `/api`, no trailing slash) so seeded licence URLs resolve publicly.
   - `FRONTEND_URL` -> deployed client origin(s), comma-separated, no trailing slash.
   - `JWT_SECRET` (same value as the Next.js client), `GOOGLE_CLIENT_ID`, `GEMINI_API_KEY`, `IMGBB_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and optional `STRIPE_BDT_PER_USD`.
   - Do **not** add `NODE_ENV` manually; Vercel provides it at runtime and setting it in the dashboard can make `npm install` skip the devDependencies required by `tsc`.
3. Deploy and confirm `GET https://<your-project>.vercel.app/api/health` returns `{ "success": true, "data": { "status": "ok", ... } }`.
4. Seed the production database from your machine (Vercel has no shell). Point `MONGODB_URI` at Atlas, allow your IP in Atlas network access, then run:

   ```bash
   npm run seed -- --force
   ```

5. Confirm the deployment is live at `https://vonmed-server.vercel.app/api/health` and that the client's `NEXT_PUBLIC_API_URL` points at `https://vonmed-server.vercel.app/api`. For a different Vercel project, substitute your own `https://<your-project>.vercel.app/api` in both places.

How it works on Vercel:

- Vercel detects Express from `src/app.ts` and runs the whole Express app as one function. Because serverless functions have no boot step, the `ensureDbConnection` middleware connects Mongoose lazily (sharing one in-flight/cached connection per function instance) before any `/api` route runs. `/api/health` stays database-free.
- Files in `public/` are served by Vercel's CDN, so `/licenses/license-bmdc-a-*.png` keep working without `express.static()`. Requests under `/api` and unknown paths are routed to the Express function.
- Vercel caps function request bodies at 4.5 MB, so image uploads must stay under that size even though the API allows up to 5 MB.

---

## Client repository & contract

- **Client app:** [`nexmed/`](../nexmed) - live at [`vonmed.vercel.app`](https://vonmed.vercel.app), source at [`AsifFoisal/Vonmed`](https://github.com/AsifFoisal/Vonmed).
- The client expects this API at `NEXT_PUBLIC_API_URL` (live: `https://vonmed-server.vercel.app/api`; local: `http://localhost:5000/api`), unwraps the `{ success, data }` envelope and sends `Authorization: Bearer <token>` from `localStorage.vonmed_token`.
- The client middleware independently verifies the same HS256 JWT with `JWT_SECRET`; keep the secret identical in both repos.
- All request/response shapes implemented here are mirrored in `nexmed/src/types/vonmed.ts`.

---

## Client contract alignment

The companion client follows the backend contract strictly, including the operator appointment state machine:

- Operator status actions are exposed only for allowed transitions: `confirmed -> in-progress`, `confirmed -> cancelled` (with a required cancellation reason sent as `cancelReason`) and `in-progress -> completed`. Pending appointments become `confirmed` through payment.
- Attendance (`present` / `absent`) is enabled only for `confirmed`, `in-progress` and `completed` appointments.
- The prescription builder is available only for `in-progress` and `completed` consultations.
- Post-auth `callbackUrl` handling is shared by login and register, with role-compatible path checks and dashboard fallback.

---

## Verification

Run locally from `server/` (no database is needed for these checks; the test helper supplies dummy environment values):

```bash
npm run typecheck
npm test
npm run build
```

- `tests/unit/` covers validation schemas (auth, users, doctors, slots, appointments, AI, admin, payments, contact), Dhaka date/reference helpers, NoSQL sanitizer, serializers (no hash or gateway-field leakage), Stripe charge conversion + revenue summary aggregation (refunds, currency filter, monthly BDT totals) and the AI emergency pre-check and JSON parser.
- `tests/integration/http.test.ts` boots the Express app and covers health, 404 envelope, CORS allowlist, Bearer auth rejection, Zod error envelopes, AI/payment validation, Stripe webhook signature rejection, malformed/oversized body handling and serving every doctor's individual bundled licence image.

**Live verification:** the production Atlas database was seeded with `npm run seed -- --force`, and the live deployment was smoke-tested at `https://vonmed-server.vercel.app/api` — `/health` returns `ok`, `/stats/public` returns live seeded counts (12 doctors, 6 departments, 6 patients), `/departments` and `/doctors/featured` respond with expected data, and CORS allows `https://vonmed.vercel.app`.

**Not covered end-to-end:** third-party flows that depend on external credentials/availability — Google OAuth token exchange, Gemini AI replies, ImgBB uploads and Stripe hosted Checkout + webhooks — should be smoke-tested after configuring real Stripe test credentials.

---

## License / attribution

Demo project for the Programming Hero Milestone assignment. Bundled certificate images in `public/licenses/` are clearly marked sample documents and are not real medical licences.
