-- CreateExtension
CREATE EXTENSION IF NOT EXISTS postgis;

-- AlterTable
ALTER TABLE "complaints" ADD COLUMN "location" geography(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("longitude", "latitude"), 4326)::geography) STORED;

-- CreateIndex
CREATE INDEX "complaints_location_idx" ON "complaints" USING GIST ("location");

-- AlterTable
ALTER TABLE "complaint_attachments" ADD COLUMN "location" geography(Point, 4326) GENERATED ALWAYS AS (CASE WHEN "latitude" IS NOT NULL AND "longitude" IS NOT NULL THEN (ST_SetSRID(ST_MakePoint("longitude", "latitude"), 4326))::geography ELSE NULL END) STORED;

-- CreateIndex
CREATE INDEX "complaint_attachments_location_idx" ON "complaint_attachments" USING GIST ("location");

-- AlterTable
ALTER TABLE "complaint_events" ADD COLUMN "location" geography(Point, 4326) GENERATED ALWAYS AS (CASE WHEN "latitude" IS NOT NULL AND "longitude" IS NOT NULL THEN (ST_SetSRID(ST_MakePoint("longitude", "latitude"), 4326))::geography ELSE NULL END) STORED;

-- CreateIndex
CREATE INDEX "complaint_events_location_idx" ON "complaint_events" USING GIST ("location");

-- DropTable
DROP TABLE IF EXISTS "idempotency_keys" CASCADE;

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL DEFAULT 'SYSTEM',
    "endpoint" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "responseStatus" INTEGER,
    "responseBody" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_tenantId_userId_endpoint_key_key" ON "idempotency_keys"("tenantId", "userId", "endpoint", "key");

-- CreateIndex
CREATE INDEX "idempotency_keys_status_createdAt_idx" ON "idempotency_keys"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
