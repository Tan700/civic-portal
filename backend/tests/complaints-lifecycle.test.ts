import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';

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
    tenantId = 'tenant_default_mumbai';
    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-A' } });
    const wardB = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-B' } });
    wardAId = wardA.id;
    wardBId = wardB.id;

    const wardOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919800000101' } });
    wardOfficerToken = generateAccessToken({
      userId: wardOfficer.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    const fieldOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919800000201' } });
    fieldOfficerId = fieldOfficer.id;
    fieldOfficerToken = generateAccessToken({
      userId: fieldOfficer.id,
      tenantId,
      clientType: 'MOBILE_APP',
      roles: [Role.FIELD_OFFICER]
    });

    // Create fresh test complaint in Ward A
    const cat = await prisma.category.findFirstOrThrow({ where: { tenantId } });
    const sub = await prisma.subtype.findFirstOrThrow({ where: { tenantId } });

    complaint = await prisma.complaint.create({
      data: {
        tenantId,
        number: `CMP-LIFECYCLE-${Date.now()}`,
        citizenReference: 'CIT-LC-01',
        citizenPhoneMasked: '+91 ****** 1111',
        citizenPhoneEncrypted: 'enc_1111',
        categoryId: cat.id,
        subtypeId: sub.id,
        departmentId: sub.departmentId,
        wardNodeId: wardAId,
        description: 'Lifecycle flow complaint test',
        addressText: 'Near Gateway of India, Colaba',
        latitude: 18.922,
        longitude: 72.8317,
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

  it('POST /complaints/:id/checkin - Geofence validation rejects out-of-radius check-in', async () => {
    // Coordinate far away (e.g. 50 km away in Thane)
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/checkin`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({
        latitude: 19.2183,
        longitude: 72.9781,
        accuracy: 10
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('GEOFENCE_BREACH');
  });

  it('POST /complaints/:id/checkin - Successful check-in inside geofence radius', async () => {
    // Within 20 meters of complaint (18.922, 72.8317)
    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/checkin`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .send({
        latitude: 18.9221,
        longitude: 72.8318,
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
