# Civic Complaint Management Web Portal

Municipal civic complaint management web portal built with Next.js (App Router, TypeScript strict), Tailwind CSS, restyled shadcn/ui primitives, `next-intl`, TanStack Query & Table, and an HTTP-only cookie BFF proxy.

## Prerequisites

- **Node.js 22.x** (enforced via `.nvmrc`, `.npmrc` `engine-strict=true`, and `package.json` `engines.node`)
- Running backend API in `/backend` (Docker Compose PostgreSQL/PostGIS + Express on port `3000`)

## Setup & Commands

```bash
cp .env.example .env.local
npm ci
npm run api:generate
npm run dev
```

### Verification Commands

- `npm run lint` — ESLint + automated raw-hex/rgb check (`scripts/check-no-raw-hex.mjs`)
- `npm run type-check` — TypeScript strict check (`tsc --noEmit`)
- `npm run api:check` — Fails if `src/api/generated/schema.ts` is out of date with `/contracts/openapi.yaml`
- `npm run test` — Vitest unit tests
- `npm run build` — Production Next.js build (`next build`)
- `npm run test:e2e` — Playwright end-to-end & axe accessibility tests against the running backend

### Running Prism Mock (for unbuilt backend endpoints)

```bash
npm run mock:api
```

Set `MOCKED_PATH_PREFIXES` in `.env.local` (comma-separated prefixes) to route specific paths to `MOCK_BASE_URL` instead of `API_BASE_URL`. In Stage 0, `MOCKED_PATH_PREFIXES` is empty because all Stage 0 endpoints are served by the real backend.

## Architecture Notes

### BFF & HTTP-Only Cookie Authentication
- Browser code never handles JWTs directly and never writes tokens to `localStorage` or `sessionStorage`.
- `POST /api/auth/otp/verify` proxies to `/api/v1/auth/otp/verify` with `clientType: "PORTAL"`, stores `accessToken` and `refreshToken` in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies, and returns only `{ user }`.
- All API calls from the browser go through `/api/proxy/[...path]`, which attaches `Authorization: Bearer <accessToken>`, `Accept-Language`, `Idempotency-Key`, and `X-Request-Id`, and strips browser cookies before forwarding upstream.
- On an upstream `401`, `/api/proxy/[...path]` performs a single-flight token refresh via `POST /api/v1/auth/refresh`, retries the request once, and clears cookies if refresh fails.

### CSRF Protection
- Mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`) to `/api/proxy/*` and `/api/auth/logout` enforce:
  1. An `Origin` (or `Referer` fallback) check matching the portal's origin.
  2. Presence of custom header `X-Portal-CSRF: 1`.

### Dev OTP Test Helper
- In `/backend/src/modules/auth/authController.ts`, `POST /api/v1/auth/otp/request` issues `'123456'` in development and calls `StubSmsService`, which logs `{ msg: '[STUB SMS PROVIDER] Dispatched OTP verification code', codeLength: 6 }` without printing the code itself.
- Playwright E2E tests read `TEST_OTP_CODE` (default `'123456'`) from the environment.

## Localization Notice (Draft Marathi Translations)

> **Important:** All Marathi (`mr`) UI strings in `src/i18n/messages/mr.json` are **provisional draft translations** created for Stage 0. They must be reviewed and verified by a native Marathi speaker before production deployment.

## Client Confirmation / TBD Items

1. **Accessibility Statement (`/accessibility`)**: Placeholder GIGW 3.0 / WCAG 2.1 AA statement page — legal entity contact, compliance officer name, and audit date are **TBD** with the client.
2. **Helpline Contact in Footer**: `GET /api/v1/branding` does not currently return `citizenHelpline`; footer displays a localized **TBD** fallback until configured.
3. **Devanagari Numerals Option**: Dates use `dd/MM/yyyy` with Western digits by default; an optional Devanagari digit preference is **TBD** with the client.
