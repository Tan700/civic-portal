# Civic Portal Backend

Backend API for Municipal Civic Complaint Management Platform.

## Database & Local Environment

Docker Compose is the single source of truth for the local database infrastructure.

### Prerequisites
- Docker & Docker Compose
- Node.js (v20+ or v24+)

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
