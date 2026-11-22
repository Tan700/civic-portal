import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';
import { env } from '../src/config/env.js';

const app = createApp();

describe('Evidence, Integrity & Audits', () => {
  let tenantId: string;
  let wardAId: string;
  let fieldOfficerToken: string;
  let auditorToken: string;
  let complaint: any;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;
    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    wardAId = wardA.id;

    const fieldOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000201' } });
    fieldOfficerToken = generateAccessToken({
      userId: fieldOfficer.id,
      tenantId,
      clientType: 'MOBILE_APP',
      roles: [Role.FIELD_OFFICER]
    });

    const auditor = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000001' } });
    auditorToken = generateAccessToken({
      userId: auditor.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.AUDITOR]
    });

    const cat = await prisma.category.findFirstOrThrow({ where: { tenantId } });
    const sub = await prisma.subtype.findFirstOrThrow({ where: { tenantId } });
    complaint = await prisma.complaint.create({
      data: {
        tenantId,
        number: `CMP-EVID-${Date.now()}`,
        citizenReference: 'CIT-EVID-01',
        citizenPhoneMasked: '+91 ****** 0301',
        citizenPhoneEncrypted: 'enc_9000000301',
        categoryId: cat.id,
        subtypeId: sub.id,
        departmentId: sub.departmentId,
        wardNodeId: wardAId,
        currentOwnerId: fieldOfficer.id,
        description: 'Evidence test complaint',
        addressText: 'Silver Oak Avenue, Neelam Nagar, Neelanchal',
        latitude: 19.1201,
        longitude: 73.0101,
        currentStatus: 'IN_PROGRESS'
      }
    });
  });

  it('POST /complaints/:id/evidence - Uploads evidence photo with physical metadata', async () => {
    const fileBuffer = Buffer.from('FAKE_JPEG_IMAGE_CONTENT_SAMPLE_123');

    const res = await request(app)
      .post(`/api/v1/complaints/${complaint.id}/evidence`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .field('kind', 'BEFORE_PHOTO')
      .field('latitude', 19.1201)
      .field('longitude', 73.0101)
      .field('accuracy', 5)
      .field('clientSha256', 'mock_sha256')
      .attach('file', fileBuffer, 'evidence.jpg');

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.sha256).toBeDefined();
    expect(res.body.signedUrl).toBeDefined();
  });

  it('PHOTO REUSE CHECK: Uploading identical photo generates an INTEGRITY FLAG', async () => {
    const fileBuffer = Buffer.from('REUSED_PHOTO_EXACT_DUPLICATE_BYTES');

    // First upload
    await request(app)
      .post(`/api/v1/complaints/${complaint.id}/evidence`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .field('kind', 'BEFORE_PHOTO')
      .field('latitude', 18.922)
      .field('longitude', 72.8317)
      .field('accuracy', 5)
      .field('clientSha256', 'hash1')
      .attach('file', fileBuffer, 'photo1.jpg');

    // Second upload of identical image
    await request(app)
      .post(`/api/v1/complaints/${complaint.id}/evidence`)
      .set('Authorization', `Bearer ${fieldOfficerToken}`)
      .set('x-assigned-wards', wardAId)
      .field('kind', 'AFTER_PHOTO')
      .field('latitude', 18.922)
      .field('longitude', 72.8317)
      .field('accuracy', 5)
      .field('clientSha256', 'hash1')
      .attach('file', fileBuffer, 'photo2.jpg');

    // Check integrity flags
    const flag = await prisma.integrityFlag.findFirst({
      where: {
        tenantId,
        type: 'PHOTO_REUSE'
      }
    });

    expect(flag).toBeDefined();
    expect(flag?.type).toBe('PHOTO_REUSE');
  });

  it('GET /flags - Lists integrity flags', async () => {
    const res = await request(app)
      .get('/api/v1/flags')
      .set('Authorization', `Bearer ${auditorToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST /audits/:id/result - Records physical audit result', async () => {
    // Create an audit item
    const audit = await prisma.audit.create({
      data: {
        tenantId,
        complaintId: complaint.id,
        sampleReason: 'Random 5% sampling',
        dueDate: new Date(Date.now() + 86400000)
      }
    });

    const res = await request(app)
      .post(`/api/v1/audits/${audit.id}/result`)
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({
        result: 'PASS',
        notes: 'Physically inspected site. Rubbish completely cleared.'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
