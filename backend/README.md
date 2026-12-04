# Civic Portal Backend

Backend API for Municipal Civic Complaint Management Platform.

## Database & Local Environment

Docker Compose is the single source of truth for the local database infrastructure.

### Prerequisites
- Docker & Docker Compose
- Node.js 22.x LTS (pinned in `backend/.nvmrc` and enforced via `backend/.npmrc` `engine-strict=true` and `engines.node` in `package.json`)

### Starting the Infrastructure Services
To start both the PostgreSQL/PostGIS database and MinIO object storage services:

```bash
docker compose up -d
```

## Known issue: MinIO image
The image tag `quay.io/minio/minio:RELEASE.2024-12-18T13-15-44Z` in `docker-compose.yml` must be verified with a real pull on a clean machine. The app uses the local storage folder in development, so MinIO is not required to run the tests.

This launches:
1. `civic_postgres` running `postgis/postgis:16-3.4-alpine` on port `5433`.
   - The initialization script in `docker-init/01-init.sh` automatically enables the `postgis` extension on `civic_db`, creates `civic_shadow_db`, and enables `postgis` on `civic_shadow_db`.
2. `civic_minio` running `quay.io/minio/minio:RELEASE.2024-12-18T13-15-44Z` on port `9000` (S3 API) and `9001` (Web Console).
   - Root user: `minioadmin`, Password: `miniopassword`.

### Environment Configuration
The database connection URLs in `.env` are:
- `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/civic_db?schema=public`
- `SHADOW_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/civic_shadow_db?schema=public`

#### Reverse Proxy & Rate Limiting (`TRUST_PROXY`)
The application controls reverse proxy header trust (`X-Forwarded-For`, etc.) via the `TRUST_PROXY` environment variable:
- `false` (default): Direct connection. Express ignores client-supplied `X-Forwarded-*` headers and rate limits directly against the remote TCP socket address. Spoofed headers cannot bypass rate limiting.
- `true`: Trust all upstream proxies. Real client IP is parsed from the leftmost entry in `X-Forwarded-For`.
- Integer (e.g. `1`): Number of reverse proxy hops to trust between the client and Express.
- Subnet or IP string (e.g. `loopback`, `10.0.0.0/8`): Trust specified upstream proxies.

### Database Commands
- **Fresh Database Setup & Seeding**:
  ```bash
  npm run db:fresh
  ```
- **Verify Zero Migration Drift**:
  ```bash
  npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$SHADOW_DATABASE_URL" --exit-code
  ```
- **Run Linting**:
  ```bash
  npm run lint
  ```
- **Run Type Checks**:
  ```bash
  npm run type-check
  ```
- **Run Test Suite**:
  ```bash
  npm test
  ```

## Localization & Draft Translations Notice
All Marathi seed text, category/subtype labels, and notification strings (`mr` locale in Prisma seeds, `NOTIFICATION_CATALOG`, and branding metadata) are provisional **draft translations**. They must be reviewed and verified by a native Marathi speaker before production deployment.

## API Routing, Reverse Proxy & Rate Limiting
- **Strict Versioned Routing**: All public and authenticated API endpoints are mounted under `/api/v1` (e.g., `/api/v1/config/client`, `/api/v1/reference-data`, `/api/v1/branding`, `/api/v1/wards/*`, `/api/v1/notifications`). The root router exposes `/health`, and `/api/v1/storage/:key` is mounted internally to serve signed evidence URLs.
- **Trust Proxy Configuration**: Express is configured with `app.set('trust proxy', env.TRUST_PROXY)` (default `false`; see `TRUST_PROXY` above) so client IP handling (`req.ip`) matches your deployment's reverse proxy setup.
- **Branding Rate Limiter**: The public `GET /api/v1/branding` endpoint is protected by an in-memory rate limiter keyed by client IP. The limit is configurable via environment variables:
  - `BRANDING_RATE_LIMIT_MAX`: Maximum requests allowed per window (default: `60`).
  - `BRANDING_RATE_LIMIT_WINDOW_MS`: Rate limiting sliding window in milliseconds (default: `60000` ms / 1 minute).
  - *Operational note*: The in-memory tracking map resets on server process restart.

## Breaking Changes
- **`GET /api/v1/wards/forward-targets`**: Returns `{ canForward, targets }` instead of a flat array, and per-item `canForward` on `WardForwardTarget` has been removed.
- **Reason Code Fields (`cannot-resolve`, `hold`, `close`, `reopen`)**: `reasonCode` is now the canonical field in both API contracts and validation; `reason` remains temporarily accepted as a deprecated fallback alias.
