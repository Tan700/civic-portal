import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role, ComplaintStatus } from '@prisma/client';
import { env } from '../src/config/env.js';

const app = createApp();

describe('Status Transitions, Immutability Triggers & Concurrency', () => {
  let tenantId: string;
  let wardNodeId: string;
  let otherWardNodeId: string;
  let catId: string;
  let subId: string;
  let deptId: string;
  let wardOfficerToken: string;
  let wardOfficerId: string;
  let fieldOfficerToken: string;
  let fieldOfficerId: string;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;

    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    const wardB = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-102' } });
    wardNodeId = wardA.id;
    otherWardNodeId = wardB.id;

    const wardOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000101' } });
    wardOfficerId = wardOfficer.id;
    wardOfficerToken = generateAccessToken({
      userId: wardOfficer.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    const fieldOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000201' } });
    fieldOfficerId = fieldOfficer.id;
    fieldOfficerToken = generateAccessToken({
      userId: fieldOfficer.id,
      tenantId,
      clientType: 'MOBILE_APP',
      roles: [Role.FIELD_OFFICER]
    });

    const cat = await prisma.category.findFirstOrThrow({ where: { tenantId } });
    const sub = await prisma.subtype.findFirstOrThrow({ where: { tenantId } });
    catId = cat.id;
    subId = sub.id;
    deptId = sub.departmentId;
  });

  // Helper to create test complaints with unique numbers
  async function createTestComplaint(status: ComplaintStatus = ComplaintStatus.SUBMITTED, currentOwnerId: string | null = null) {
    return prisma.complaint.create({
      data: {
        tenantId,
        number: `CMP-TEST-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
        citizenReference: 'CIT-TEST-999',
        citizenPhoneMasked: '+91 ****** 0001',
        citizenPhoneEncrypted: 'enc_9000000001',
        categoryId: catId,
        subtypeId: subId,
        departmentId: deptId,
        wardNodeId,
        description: 'Test complaint for transition checks',
        addressText: 'Near Starling Circle, Neelam Nagar',
        latitude: 19.1201,
        longitude: 73.0101,
        currentStatus: status,
        currentOwnerId
      }
    });
  }

  describe('Database Append-Only Triggers Immutability', () => {
    it('PostgreSQL trigger PREVENTS UPDATE on complaint_events', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const event = await prisma.complaintEvent.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          actorId: wardOfficerId,
          actorName: 'Ward Officer',
          role: Role.WARD_OFFICER,
          action: 'MARK_SEEN',
          fromStatus: ComplaintStatus.SUBMITTED,
          toStatus: ComplaintStatus.SEEN
        }
      });

      // Attempt raw UPDATE on complaint_events
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE "complaint_events" SET "action" = 'TAMPERED' WHERE "id" = '${event.id}'`
        )
      ).rejects.toThrow(/append-only: UPDATE, DELETE, and TRUNCATE are prohibited/);
    });

    it('PostgreSQL trigger PREVENTS DELETE on complaint_events', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const event = await prisma.complaintEvent.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          actorId: wardOfficerId,
          actorName: 'Ward Officer',
          role: Role.WARD_OFFICER,
          action: 'MARK_SEEN',
          fromStatus: ComplaintStatus.SUBMITTED,
          toStatus: ComplaintStatus.SEEN
        }
      });

      // Attempt raw DELETE on complaint_events
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM "complaint_events" WHERE "id" = '${event.id}'`)
      ).rejects.toThrow(/append-only: UPDATE, DELETE, and TRUNCATE are prohibited/);
    });

    it('PostgreSQL trigger PREVENTS UPDATE on audit_log', async () => {
      const audit = await prisma.auditLog.create({
        data: {
          tenantId,
          actorId: wardOfficerId,
          actorRole: 'WARD_OFFICER',
          action: 'TEST_AUDIT',
          entityType: 'TEST',
          entityId: 'test-entity-1'
        }
      });

      // Attempt raw UPDATE on audit_log
      await expect(
        prisma.$executeRawUnsafe(`UPDATE "audit_log" SET "action" = 'TAMPERED' WHERE "id" = '${audit.id}'`)
      ).rejects.toThrow(/append-only: UPDATE, DELETE, and TRUNCATE are prohibited/);
    });

    it('PostgreSQL trigger PREVENTS DELETE on audit_log', async () => {
      const audit = await prisma.auditLog.create({
        data: {
          tenantId,
          actorId: wardOfficerId,
          actorRole: 'WARD_OFFICER',
          action: 'TEST_AUDIT',
          entityType: 'TEST',
          entityId: 'test-entity-2'
        }
      });

      // Attempt raw DELETE on audit_log
      await expect(
        prisma.$executeRawUnsafe(`DELETE FROM "audit_log" WHERE "id" = '${audit.id}'`)
      ).rejects.toThrow(/append-only: UPDATE, DELETE, and TRUNCATE are prohibited/);
    });

    it('PostgreSQL trigger PREVENTS TRUNCATE on complaint_events and audit_log', async () => {
      await expect(
        prisma.$executeRawUnsafe(`TRUNCATE TABLE "complaint_events"`)
      ).rejects.toThrow(/append-only: UPDATE, DELETE, and TRUNCATE are prohibited/);

      await expect(
        prisma.$executeRawUnsafe(`TRUNCATE TABLE "audit_log"`)
      ).rejects.toThrow(/append-only: UPDATE, DELETE, and TRUNCATE are prohibited/);
    });
  });

  describe('Illegal Transition on Each Action Returns 400 INVALID_TRANSITION and Writes to audit_log', () => {
    it('1. seen: cannot mark seen when RESOLVED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.RESOLVED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/seen`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');

      // Verify write to audit_log
      const log = await prisma.auditLog.findFirst({
        where: {
          tenantId,
          entityId: complaint.id,
          action: 'REJECTED_TRANSITION'
        },
        orderBy: { createdAt: 'desc' }
      });
      expect(log).not.toBeNull();
      expect(JSON.parse(log!.details!).rejectionCode).toBe('INVALID_TRANSITION');
    });

    it('2. assign: cannot assign when RESOLVED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.RESOLVED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ assigneeId: fieldOfficerId });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('3. accept: cannot self-accept when IN_PROGRESS', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.IN_PROGRESS, fieldOfficerId);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/accept`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardNodeId);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('4. checkin: cannot check in when SUBMITTED (must be ASSIGNED)', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/checkin`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ latitude: 19.1201, longitude: 73.0101, accuracy: 5 });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('5. resolve: cannot resolve when SUBMITTED (must be IN_PROGRESS)', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/resolve`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({
          beforeAttachmentId: '00000000-0000-0000-0000-000000000001',
          afterAttachmentId: '00000000-0000-0000-0000-000000000002',
          resolutionNote: 'Fixed'
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('6. cannot-resolve: cannot reject resolution when SUBMITTED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/cannot-resolve`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ reason: 'Obstacle blocked access' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('7. review: cannot review resolution when SUBMITTED (must be RESOLVED_PENDING_APPROVAL)', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/review`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ action: 'APPROVE' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('8. hold: cannot hold when RESOLVED (only open complaints can be held)', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.RESOLVED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/hold`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ reason: 'Waiting for monsoon road repair permit' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('9. resume: cannot resume when SUBMITTED (must be ON_HOLD)', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/resume`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('10. close: cannot close when RESOLVED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.RESOLVED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ closureType: 'CLOSED_FAKE', reason: 'Spam submission' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('11. reopen: cannot reopen when SUBMITTED (must be RESOLVED or CLOSED_*)', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/reopen`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ reason: 'Resident reported issue still persists' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });

    it('12. forward: cannot forward when RESOLVED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.RESOLVED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ targetWardNodeId: otherWardNodeId, reason: 'Wrong ward boundary' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TRANSITION');
    });
  });

  describe('Wrong Role Returns 403 FORBIDDEN and Logs to audit_log', () => {
    it('Field officer cannot perform assign action', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ assigneeId: fieldOfficerId });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');

      const log = await prisma.auditLog.findFirst({
        where: {
          tenantId,
          entityId: complaint.id,
          action: 'REJECTED_TRANSITION'
        },
        orderBy: { createdAt: 'desc' }
      });
      expect(log).not.toBeNull();
      expect(JSON.parse(log!.details!).rejectionCode).toBe('FORBIDDEN');
    });

    it('Ward officer cannot perform checkin action', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.ASSIGNED, fieldOfficerId);
      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/checkin`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ latitude: 19.1201, longitude: 73.0101, accuracy: 5 });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  });

  describe('Hold and Resume Restores Exact Previous Status', () => {
    it('Puts SUBMITTED complaint ON_HOLD and resumes to SUBMITTED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);

      // Place on hold
      const holdRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/hold`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ reason: 'Waiting for material supply from vendor' });

      expect(holdRes.status).toBe(200);
      expect(holdRes.body.status).toBe(ComplaintStatus.ON_HOLD);

      const heldComplaint = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(heldComplaint.currentStatus).toBe(ComplaintStatus.ON_HOLD);
      expect(heldComplaint.statusBeforeHold).toBe(ComplaintStatus.SUBMITTED);

      // Resume
      const resumeRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/resume`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId);

      expect(resumeRes.status).toBe(200);
      expect(resumeRes.body.status).toBe(ComplaintStatus.SUBMITTED);

      const resumedComplaint = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(resumedComplaint.currentStatus).toBe(ComplaintStatus.SUBMITTED);
      expect(resumedComplaint.statusBeforeHold).toBeNull();
    });

    it('Puts ASSIGNED complaint ON_HOLD and resumes to ASSIGNED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.ASSIGNED, fieldOfficerId);

      // Place on hold
      const holdRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/hold`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ reason: 'Waiting for trench permit' });

      expect(holdRes.status).toBe(200);
      expect(holdRes.body.status).toBe(ComplaintStatus.ON_HOLD);

      // Resume
      const resumeRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/resume`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId);

      expect(resumeRes.status).toBe(200);
      expect(resumeRes.body.status).toBe(ComplaintStatus.ASSIGNED);

      const resumedComplaint = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(resumedComplaint.currentStatus).toBe(ComplaintStatus.ASSIGNED);
    });
  });

  describe('Forward Limit Enforcement', () => {
    it('Rejects forwarding when forward limit is reached', async () => {
      // Create complaint with forwardCount = 2 (default max_forward_count is 2)
      const complaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `CMP-FWD-LIMIT-${Date.now()}`,
          citizenReference: 'CIT-FWD-LIMIT',
          citizenPhoneMasked: '+91 ****** 0001',
          citizenPhoneEncrypted: 'enc_9000000001',
          categoryId: catId,
          subtypeId: subId,
          departmentId: deptId,
          wardNodeId,
          description: 'Complaint at forward limit threshold',
          addressText: 'Near Starling Circle',
          latitude: 19.1201,
          longitude: 73.0101,
          currentStatus: ComplaintStatus.SUBMITTED,
          forwardCount: 3
        }
      });

      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ targetWardNodeId: otherWardNodeId, reason: 'Attempting 3rd forward' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('FORWARD_LIMIT_REACHED');

      // Verify audit log write
      const log = await prisma.auditLog.findFirst({
        where: {
          tenantId,
          entityId: complaint.id,
          action: 'REJECTED_TRANSITION'
        },
        orderBy: { createdAt: 'desc' }
      });
      expect(log).not.toBeNull();
      expect(JSON.parse(log!.details!).error).toContain('Maximum allowed forward limit');
    });
  });

  describe('Close and Reject-then-Reopen Flow', () => {
    it('Closes open complaint with reason, then reopens it', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);

      // Close complaint
      const closeRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({
          closureType: 'CLOSED_DUPLICATE',
          reason: 'Identical to CMP-2026-0001 reported earlier today'
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.status).toBe(ComplaintStatus.CLOSED_DUPLICATE);

      // Reopen complaint
      const reopenRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/reopen`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({ reason: 'Citizen called back stating problem is on opposite side of street' });

      expect(reopenRes.status).toBe(200);
      expect(reopenRes.body.status).toBe(ComplaintStatus.REOPENED);

      const dbComplaint = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(dbComplaint.currentStatus).toBe(ComplaintStatus.REOPENED);
      expect(dbComplaint.currentOwnerId).toBeNull();
    });

    it('Rejects resolution (review: REJECT) which transitions to REOPENED, then re-assigns', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.IN_PROGRESS, fieldOfficerId);

      // Create attachments
      const beforePhoto = await prisma.complaintAttachment.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          kind: 'BEFORE_PHOTO',
          storageKey: 'before_reject_test.jpg',
          sha256: `sha256_before_${Date.now()}`,
          capturedAtDevice: new Date(),
          receivedAtServer: new Date()
        }
      });
      const afterPhoto = await prisma.complaintAttachment.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          kind: 'AFTER_PHOTO',
          storageKey: 'after_reject_test.jpg',
          sha256: `sha256_after_${Date.now()}`,
          capturedAtDevice: new Date(),
          receivedAtServer: new Date()
        }
      });

      // Field officer resolves
      const resolveRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/resolve`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({
          beforeAttachmentId: beforePhoto.id,
          afterAttachmentId: afterPhoto.id,
          resolutionNote: 'Pothole patch completed'
        });
      expect(resolveRes.status).toBe(200);

      // Ward officer rejects resolution
      const reviewRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/review`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardNodeId)
        .send({
          action: 'REJECT',
          rejectionReason: 'After photo shows incomplete asphalt levelling'
        });

      expect(reviewRes.status).toBe(200);
      expect(reviewRes.body.status).toBe(ComplaintStatus.REOPENED);

      const dbComplaint = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(dbComplaint.currentStatus).toBe(ComplaintStatus.REOPENED);
      expect(dbComplaint.currentOwnerId).toBeNull();
    });
  });

  describe('Conditional Concurrency / Race Condition Defense', () => {
    it('Two simultaneous requests cannot both succeed if status changes', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);

      // Fire two markSeen requests simultaneously
      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/v1/complaints/${complaint.id}/seen`)
          .set('Authorization', `Bearer ${wardOfficerToken}`)
          .set('x-assigned-wards', wardNodeId),
        request(app)
          .post(`/api/v1/complaints/${complaint.id}/seen`)
          .set('Authorization', `Bearer ${wardOfficerToken}`)
          .set('x-assigned-wards', wardNodeId)
      ]);

      const statuses = [res1.status, res2.status].sort();
      // One MUST succeed (200) and one MUST be rejected with 400 INVALID_TRANSITION
      expect(statuses).toEqual([200, 400]);

      const failedRes = res1.status === 400 ? res1 : res2;
      expect(failedRes.body.code).toBe('INVALID_TRANSITION');
    });
  });
});
