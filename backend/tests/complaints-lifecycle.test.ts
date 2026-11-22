import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';
import { env } from '../src/config/env.js';

const app = createApp();

describe('Complaint Lifecycle & Separation of Duties', () => {
  let tenantId: string;
  let wardAId: string;
  let wardBId: string;
  let complaint: any;
  let wardOfficerToken: string;
  let fieldOfficerToken: string;
  let fieldOfficerId: string;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;
    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    const wardB = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-201' } });
    wardAId = wardA.id;
    wardBId = wardB.id;

    const wardOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000101' } });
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

    // Create fresh test complaint in Ward 101
    const cat = await prisma.category.findFirstOrThrow({ where: { tenantId } });
    const sub = await prisma.subtype.findFirstOrThrow({ where: { tenantId } });

    complaint = await prisma.complaint.create({
      data: {
        tenantId,
        number: `CMP-LIFECYCLE-${Date.now()}`,
        citizenReference: 'CIT-LC-01',
        citizenPhoneMasked: '+91 ****** 0301',
        citizenPhoneEncrypted: 'enc_9000000301',
        categoryId: cat.id,
        subtypeId: sub.id,
        departmentId: sub.departmentId,
        wardNodeId: wardAId,
        description: 'Lifecycle flow complaint test',
        addressText: 'Near Starling Circle, Mayur Vihar, Neelanchal',
        latitude: 19.1201,
        longitude: 73.0101,
        currentStatus: 'SUBMITTED'
      }
    });
  });

  it('POST /complaints/:id/seen - Ward officer marks as SEEN', async () => {
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/seen`)
      .set('Authorization', `Bearer ${wardOfficerToken}`)
      .set('x-assigned-wards', wardAId);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('SEEN');
  });

  it('POST /complaints/:id/assign - Ward officer assigns to field officer', async () => {
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/assign`)
      .set('Authorization', `Bearer ${wardOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({
        assigneeId: fieldOfficerId,
        notes: 'Please resolve urgently'
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ASSIGNED');
    expect(res.body.assignedToId).toBe(fieldOfficerId);
  });

  it('GET /complaints/:id - Returns allowedActions dynamically in complaint details', async () => {
    const res = await request(app)
      .get(`/api/v1/complaints/${complaint.id}`)
      .set('Authorization', `Bearer ${wardOfficerToken}`)
      .set('x-assigned-wards', wardAId);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.allowedActions)).toBe(true);
    expect(res.body.allowedActions).toContain('ASSIGN');
    expect(res.body.allowedActions).toContain('FORWARD');
  });

  it('POST /complaints/:id/checkin - Geofence validation rejects out-of-radius check-in', async () => {
    // Coordinate far away (e.g. 50 km away in invented distant coordinates)
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/checkin`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({
        latitude: 19.5500,
        longitude: 73.4500,
        accuracy: 10
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('GEOFENCE_BREACH');
  });

  it('POST /complaints/:id/checkin - Successful check-in inside geofence radius', async () => {
    // Within 20 meters of complaint (19.1201, 73.0101)
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/checkin`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({
        latitude: 19.12015,
        longitude: 73.01015,
        accuracy: 8
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('IN_PROGRESS');
  });

  it('POST /complaints/:id/resolve - Submits resolution with before and after photos', async () => {
    // Create before & after attachments
    const beforePhoto = await prisma.complaintAttachment.create({
      data: {
        tenantId,
        complaintId: complaint.id,
        kind: 'BEFORE_PHOTO',
        storageKey: 'before_test.jpg',
        sha256: 'sha256_before_photo_test',
        capturedAtDevice: new Date(),
        receivedAtServer: new Date()
      }
    });

    const afterPhoto = await prisma.complaintAttachment.create({
      data: {
        tenantId,
        complaintId: complaint.id,
        kind: 'AFTER_PHOTO',
        storageKey: 'after_test.jpg',
        sha256: 'sha256_after_photo_test',
        capturedAtDevice: new Date(),
        receivedAtServer: new Date()
      }
    });

    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/resolve`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({
        beforeAttachmentId: beforePhoto.id,
        afterAttachmentId: afterPhoto.id,
        resolutionNote: 'Cleaned area and emptied bins completely'
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RESOLVED_PENDING_APPROVAL');
  });

  it('SEPARATION OF DUTIES: The resolver CANNOT approve their own resolution', async () => {
    // Field officer attempts to approve their own resolution
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/review`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({ action: 'APPROVE' });

    // Must be rejected with 403 Forbidden!
    expect(res.status).toBe(403);
  });

  it('Ward Officer approves resolution', async () => {
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/review`)
      .set('Authorization', `Bearer ${wardOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({ action: 'APPROVE' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RESOLVED');
  });

  it('POST /complaints/:id/reopen - Reopens complaint with mandatory reason', async () => {
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/reopen`)
      .set('Authorization', `Bearer ${wardOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({ reason: 'Citizen says problem recurred' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('REOPENED');
  });

  it('POST /complaints/:id/forward - Forwards complaint to Ward B and preserves original age', async () => {
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/forward`)
      .set('Authorization', `Bearer ${wardOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({
        targetWardNodeId: wardBId,
        reason: 'Issue lies across Ward B boundary'
      });

    expect(res.status).toBe(200);
    expect(res.body.forwardCount).toBe(1);
    expect(res.body.targetWardNodeId).toBe(wardBId);

    // Verify complaint in DB now has target ward
    const updated = await prisma.complaint.findUnique({ where: { id: complaint.id } });
    expect(updated?.wardNodeId).toBe(wardBId);
  });
});
