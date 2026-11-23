-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "complaints" ADD COLUMN     "arbitrationNodeId" TEXT,
ADD COLUMN     "isUnderArbitration" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pendingClosureProposalId" TEXT;

-- AlterTable
ALTER TABLE "escalation_events" ADD COLUMN     "targetNodeId" TEXT;

-- AlterTable
ALTER TABLE "forwards" ADD COLUMN     "pendingComplaintId" TEXT;

-- CreateTable
CREATE TABLE "closure_proposals" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "proposedById" TEXT NOT NULL,
    "proposedClosure" "ComplaintStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "pendingComplaintId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "closure_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "closure_proposals_pendingComplaintId_key" ON "closure_proposals"("pendingComplaintId");

-- CreateIndex
CREATE INDEX "closure_proposals_tenantId_complaintId_idx" ON "closure_proposals"("tenantId", "complaintId");

-- CreateIndex
CREATE UNIQUE INDEX "complaints_pendingClosureProposalId_key" ON "complaints"("pendingClosureProposalId");

-- CreateIndex
CREATE UNIQUE INDEX "forwards_pendingComplaintId_key" ON "forwards"("pendingComplaintId");

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_arbitrationNodeId_fkey" FOREIGN KEY ("arbitrationNodeId") REFERENCES "org_nodes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalation_events" ADD CONSTRAINT "escalation_events_targetNodeId_fkey" FOREIGN KEY ("targetNodeId") REFERENCES "org_nodes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closure_proposals" ADD CONSTRAINT "closure_proposals_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closure_proposals" ADD CONSTRAINT "closure_proposals_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "complaints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closure_proposals" ADD CONSTRAINT "closure_proposals_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closure_proposals" ADD CONSTRAINT "closure_proposals_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
