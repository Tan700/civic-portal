# Backend Gaps & Contract Discrepancies

This running log tracks discrepancies between `/contracts/openapi.yaml`, `/portal/PRD.md`, and the running `/backend` implementation. Never modify `/backend` or `/contracts` from `/portal`.

## Stage 0

### 1. `GET /api/v1/branding` — `themeTokens` shape, missing `citizenHelpline`, and unserved `logoUrl`
- **Endpoint:** `GET /api/v1/branding`
- **Expected (per `/contracts/openapi.yaml` `BrandingResponse`):**
  - `themeTokens` keys: `bg`, `surface`, `border`, `primary`, `primaryHover`, `primarySubtle`, `success`, `warning`, `danger`, `info` (aligned with PRD §3 palette `#F6F7F9`, `#E2E5EA`, etc.).
  - `citizenHelpline`: optional helpline string shown in footer/help.
  - `logoUrl`: resolvable asset URL.
- **Actual (observed in `backend/src/modules/config/configController.ts` lines 170–184 & `backend/src/app.ts`):**
  - `themeTokens` returns `{ bg: "#F8FAFC", surface: "#FFFFFF", textPrimary: "#0F172A", textSecondary: "#64748B", border: "#E2E8F0" }` (uses `textPrimary`/`textSecondary` instead of contract keys, and uses Slate hex values instead of PRD §3 hex values).
  - `citizenHelpline` is omitted.
  - `logoUrl` is `"/branding/logo-placeholder.svg"`, and Express (`backend/src/app.ts`) does not mount a `/branding` static route.
- **Portal fallback:**
  - Portal keeps `/portal/src/styles/tokens.css` (PRD §3 exact values) as authoritative CSS variables, applies `primaryColor` safely if valid, serves a neutral placeholder mark from `/portal/public/branding/logo-placeholder.svg`, and displays a TBD helpline fallback in the footer when `citizenHelpline` is absent.

### 2. `POST /api/v1/auth/otp/request` & `POST /api/v1/auth/otp/verify` — Missing rate limiting (`429 TOO_MANY_REQUESTS`)
- **Endpoint:** `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/verify`
- **Expected (per `/contracts/openapi.yaml` and PRD §6.1 / PRD 2 §7):**
  - Rate limiting and lockout returning HTTP `429` with `{ code: "TOO_MANY_REQUESTS", message, requestId }` and `Retry-After`.
- **Actual (observed in `backend/src/modules/auth/authRoutes.ts` & `authController.ts`):**
  - No rate limiter middleware is attached to `/auth/otp/request` or `/auth/otp/verify`, and `cached.attempts` is incremented without lockout.
- **Portal handling:**
  - Portal implements full `429 TOO_MANY_REQUESTS` + `Retry-After` countdown UI on `/login`, verified via Vitest unit/route tests and Playwright mocked-429 test.

### 3. `GET /api/v1/me` & `POST /api/v1/auth/otp/verify` — `lastLoginAt` omitted on `User`
- **Endpoint:** `GET /api/v1/me`, `POST /api/v1/auth/otp/verify`
- **Expected (per `/contracts/openapi.yaml` `User` schema):** Optional `lastLoginAt` (`date-time | null`).
- **Actual (observed in `backend/src/modules/auth/authController.ts` lines 160–177 & 270–287):** `lastLoginAt` is not included in the returned `user` JSON object.
- **Portal handling:** Safely handles `lastLoginAt` as optional/absent.
