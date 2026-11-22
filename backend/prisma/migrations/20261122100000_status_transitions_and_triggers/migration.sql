-- AlterTable
ALTER TABLE "complaints" ADD COLUMN     "statusBeforeHold" "ComplaintStatus";

-- AlterTable
ALTER TABLE "holds" ADD COLUMN     "previousStatus" "ComplaintStatus";

-- CreateTable
CREATE TABLE "status_transitions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fromStatus" "ComplaintStatus" NOT NULL,
    "toStatus" "ComplaintStatus" NOT NULL,
    "action" TEXT NOT NULL,
    "allowedRoles" "Role"[],
    "extraRules" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "status_transitions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "status_transitions_tenantId_fromStatus_toStatus_action_key" ON "status_transitions"("tenantId", "fromStatus", "toStatus", "action");

-- AddForeignKey
ALTER TABLE "status_transitions" ADD CONSTRAINT "status_transitions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Append-Only Triggers for complaint_events and audit_log
CREATE OR REPLACE FUNCTION prevent_modification_or_deletion()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only: UPDATE, DELETE, and TRUNCATE are prohibited.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_block_complaint_events_mod ON complaint_events;
CREATE TRIGGER trg_block_complaint_events_mod
BEFORE UPDATE OR DELETE ON complaint_events
FOR EACH ROW EXECUTE FUNCTION prevent_modification_or_deletion();

DROP TRIGGER IF EXISTS trg_block_complaint_events_truncate ON complaint_events;
CREATE TRIGGER trg_block_complaint_events_truncate
BEFORE TRUNCATE ON complaint_events
FOR EACH STATEMENT EXECUTE FUNCTION prevent_modification_or_deletion();

DROP TRIGGER IF EXISTS trg_block_audit_log_mod ON audit_log;
CREATE TRIGGER trg_block_audit_log_mod
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION prevent_modification_or_deletion();

DROP TRIGGER IF EXISTS trg_block_audit_log_truncate ON audit_log;
CREATE TRIGGER trg_block_audit_log_truncate
BEFORE TRUNCATE ON audit_log
FOR EACH STATEMENT EXECUTE FUNCTION prevent_modification_or_deletion();
