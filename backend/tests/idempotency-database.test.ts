import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role, ComplaintStatus } from '@prisma/client';
import { env } from '../src/config/env.js';

const app = createApp();

describe('Part 2: Database-Backed Idempotency Middleware', () => {
  let tenantId: string;
  let wardAId: string;
  let wardOfficer: any;
  let wardOfficerToken: string;
  let fieldOfficer: any;
  let _fieldOfficerToken: string;
  let categoryId: string;
  let subtypeId: string;
  let departmentId: string;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;
    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    wardAId = wardA.id;

    wardOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000101' } });
    wardOfficerToken = generateAccessToken({
      userId: wardOfficer.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    fieldOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000201' } });
    _fieldOfficerToken = generateAccessToken({
      userId: fieldOfficer.id,
      tenantId,
      clientType: 'MOBILE_APP',
      roles: [Role.FIELD_OFFICER]
    });

    const cat = await prisma.category.findFirstOrThrow({ where: { tenantId, code: 'SANITATION' } });
    const sub = await prisma.subtype.findFirstOrThrow({ where: { tenantId, categoryId: cat.id } });
    categoryId = cat.id;
    subtypeId = sub.id;
    departmentId = sub.departmentId;
  });

  async function createTestComplaint(initialStatus: ComplaintStatus = ComplaintStatus.SUBMITTED) {
    return prisma.complaint.create({
      data: {
        tenantId,
        number: `CMP-IDEMP-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        citizenReference: `CIT-IDEMP-${Date.now()}`,
        citizenPhoneMasked: '+91 ****** 0301',
        citizenPhoneEncrypted: 'enc_9000000301',
        categoryId,
        subtypeId,
        departmentId,
        wardNodeId: wardAId,
        description: 'Idempotency test complaint',
        addressText: 'Idempotency test address',
        latitude: 19.1201,
        longitude: 73.0101,
        currentStatus: initialStatus,
        currentOwnerId: initialStatus === ComplaintStatus.ASSIGNED ? fieldOfficer.id : undefined
      }
    });
  }

  describe('8.1 Duplicate request with same key and body', () => {
    it('Returns saved response and creates only one event in database', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const idempotencyKey = `idemp-seen-${Date.now()}`;

      // First request
      const res1 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/seen`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey);

      expect(res1.status).toBe(200);
      expect(res1.body.status).toBe('SEEN');

      // Verify idempotency record in DB
      const record = await prisma.idempotencyKey.findFirst({
        where: { tenantId, key: idempotencyKey }
      });
      expect(record).toBeDefined();
      expect(record?.status).toBe('COMPLETED');
      expect(record?.responseStatus).toBe(200);
      expect(JSON.parse(record?.responseBody || '{}').status).toBe('SEEN');

      // Verify complaint event count (action is MARK_SEEN)
      const eventsAfterFirst = await prisma.complaintEvent.count({
        where: { complaintId: complaint.id, action: 'MARK_SEEN' }
      });
      expect(eventsAfterFirst).toBe(1);

      // Duplicate request with exact same key and payload
      const res2 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/seen`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey);

      expect(res2.status).toBe(200);
      expect(res2.body.status).toBe('SEEN');

      // Verify no extra event was created in DB
      const eventsAfterSecond = await prisma.complaintEvent.count({
        where: { complaintId: complaint.id, action: 'MARK_SEEN' }
      });
      expect(eventsAfterSecond).toBe(1);
    });
  });

  describe('8.2 Server restart simulation', () => {
    it('Returns saved result from database when retried against a fresh app instance', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const idempotencyKey = `idemp-restart-${Date.now()}`;

      // Request on original app instance
      const res1 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/seen`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey);

      expect(res1.status).toBe(200);

      // Simulate server restart by creating a completely new app instance
      const freshApp = createApp();

      // Retry request on fresh app instance
      const res2 = await request(freshApp)
        .post(`/api/v1/complaints/${complaint.id}/seen`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey);

      expect(res2.status).toBe(200);
      expect(res2.body.status).toBe('SEEN');

      // Still only one event in DB
      const eventCount = await prisma.complaintEvent.count({
        where: { complaintId: complaint.id, action: 'MARK_SEEN' }
      });
      expect(eventCount).toBe(1);
    });
  });

  describe('8.3 Same key with different request body returns HTTP 422', () => {
    it('Reusing key with different body returns 422 with IDEMPOTENCY_KEY_REUSED', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const idempotencyKey = `idemp-payload-${Date.now()}`;

      // 1. Initial valid request with body A
      const res1 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey)
        .send({
          assigneeId: fieldOfficer.id,
          notes: 'First assignment instructions'
        });

      expect(res1.status).toBe(200);
      expect(res1.body.status).toBe('ASSIGNED');

      // 2. Reusing same key with different body B
      const res2 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey)
        .send({
          assigneeId: fieldOfficer.id,
          notes: 'Modified conflicting assignment instructions'
        });

      expect(res2.status).toBe(422);
      expect(res2.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });
  });

  describe('8.4 Concurrent requests with the same idempotency key', () => {
    it('Two simultaneous requests execute action only once', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const idempotencyKey = `idemp-concurrent-${Date.now()}`;

      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/v1/complaints/${complaint.id}/seen`)
          .set('Authorization', `Bearer ${wardOfficerToken}`)
          .set('x-assigned-wards', wardAId)
          .set('Idempotency-Key', idempotencyKey),
        request(app)
          .post(`/api/v1/complaints/${complaint.id}/seen`)
          .set('Authorization', `Bearer ${wardOfficerToken}`)
          .set('x-assigned-wards', wardAId)
          .set('Idempotency-Key', idempotencyKey)
      ]);

      const statuses = [res1.status, res2.status];
      // At least one must succeed with 200
      expect(statuses).toContain(200);

      // The other must be either 200 (if it waited and returned cached) or 409 (conflict with retry hint)
      for (const st of statuses) {
        expect([200, 409]).toContain(st);
      }

      if (statuses.includes(409)) {
        const conflictRes = res1.status === 409 ? res1 : res2;
        expect(conflictRes.body.code).toBe('CONCURRENT_REQUEST');
        expect(conflictRes.headers['retry-after']).toBe('2');
      }

      // Exactly one MARK_SEEN event created in DB
      const eventCount = await prisma.complaintEvent.count({
        where: { complaintId: complaint.id, action: 'MARK_SEEN' }
      });
      expect(eventCount).toBe(1);
    });
  });

  describe('8.5 Failed action leaves no stuck IN_PROGRESS key', () => {
    it('Clean up idempotency key on failure allowing subsequent attempts', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const idempotencyKey = `idemp-fail-clean-${Date.now()}`;

      // Request that fails validation (invalid assigneeId uuid)
      const failRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey)
        .send({
          assigneeId: 'not-a-valid-uuid',
          notes: 'Invalid assignment'
        });

      expect(failRes.status).toBe(400);

      // Verify no stuck IN_PROGRESS key exists
      const stuckRecord = await prisma.idempotencyKey.findFirst({
        where: { tenantId, key: idempotencyKey, status: 'IN_PROGRESS' }
      });
      expect(stuckRecord).toBeNull();

      // Now retry with valid payload using the SAME key
      const successRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey)
        .send({
          assigneeId: fieldOfficer.id,
          notes: 'Valid assignment after failed attempt'
        });

      expect(successRes.status).toBe(200);
      expect(successRes.body.status).toBe('ASSIGNED');
    });
  });

  describe('8.6 Abandoned-key takeover', () => {
    it('Takes over an IN_PROGRESS key older than the 60 second timeout', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const idempotencyKey = `idemp-abandoned-${Date.now()}`;
      const endpoint = `/api/v1/complaints/${complaint.id}/seen`;

      // Express body parser produces {} for requests without a body
      const bodyStr = '{}';
      const hashInput = `POST:${endpoint}:${bodyStr}`;
      const requestHash = crypto.createHash('sha256').update(hashInput).digest('hex');

      // Insert an abandoned IN_PROGRESS record older than 60s (e.g. 75 seconds ago)
      const abandonedDate = new Date(Date.now() - 75000);
      await prisma.idempotencyKey.create({
        data: {
          tenantId,
          userId: wardOfficer.id,
          endpoint,
          key: idempotencyKey,
          requestHash,
          status: 'IN_PROGRESS',
          createdAt: abandonedDate,
          updatedAt: abandonedDate
        }
      });

      // Send request with that same key
      const res = await request(app)
        .post(endpoint)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('SEEN');

      // Verify record is now updated to COMPLETED (polling briefly for async DB write)
      let record: any = null;
      for (let i = 0; i < 20; i++) {
        record = await prisma.idempotencyKey.findFirst({
          where: { tenantId, key: idempotencyKey }
        });
        if (record?.status === 'COMPLETED') break;
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(record?.status).toBe('COMPLETED');
      expect(record?.responseStatus).toBe(200);
    });
  });

  describe('8.7 reveal-citizen-phone bypasses idempotency storage and never saves phone', () => {
    it('Does not store unmasked phone in idempotency table and writes audit log on every call', async () => {
      const complaint = await createTestComplaint(ComplaintStatus.SUBMITTED);
      const idempotencyKey = `idemp-reveal-${Date.now()}`;

      // First reveal call
      const res1 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/reveal-citizen-phone`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey)
        .send({ reason: 'Citizen verification round 1' });

      expect(res1.status).toBe(200);
      expect(res1.body.citizenPhone).toBe('+919000000301');

      // Second reveal call with same key
      const res2 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/reveal-citizen-phone`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .set('Idempotency-Key', idempotencyKey)
        .send({ reason: 'Citizen verification round 2' });

      expect(res2.status).toBe(200);
      expect(res2.body.citizenPhone).toBe('+919000000301');

      // 1. Verify idempotency table has NO record for this key or endpoint
      const idempRecord = await prisma.idempotencyKey.findFirst({
        where: { tenantId, key: idempotencyKey }
      });
      expect(idempRecord).toBeNull();

      // 2. Verify that two separate audit log entries were created
      const auditEntries = await prisma.auditLog.findMany({
        where: {
          tenantId,
          entityId: complaint.id,
          action: 'CITIZEN_PHONE_REVEALED'
        }
      });
      expect(auditEntries.length).toBe(2);

      // 3. Confirm unmasked phone number is NEVER stored in idempotency table
      const leakCheck = await prisma.idempotencyKey.findMany({
        where: {
          responseBody: {
            contains: '+919000000301'
          }
        }
      });
      expect(leakCheck.length).toBe(0);
    });
  });
});
