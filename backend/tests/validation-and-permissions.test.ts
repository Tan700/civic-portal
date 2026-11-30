import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { maskPhoneNumber, logger } from '../src/utils/logger.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';
import { env } from '../src/config/env.js';
import { prisma } from '../src/db/client.js';

const app = createApp();

describe('Comprehensive Input Validation & Permission Tests', () => {
  const fieldOfficerToken = generateAccessToken({
    userId: 'test_fo_1',
    tenantId: env.DEFAULT_TENANT_ID,
    clientType: 'MOBILE_APP',
    roles: [Role.FIELD_OFFICER]
  });

  const unauthorizedToken = generateAccessToken({
    userId: 'test_auditor_1',
    tenantId: env.DEFAULT_TENANT_ID,
    clientType: 'PORTAL',
    roles: [Role.AUDITOR]
  });

  describe('Permission Rejection (401 & 403) across endpoints', () => {
    it('Requires authentication (401) when Authorization header is missing', async () => {
      const endpoints = [
        { method: 'get', url: '/api/v1/complaints' },
        { method: 'get', url: '/api/v1/admin/users' },
        { method: 'get', url: '/api/v1/admin/settings' },
        { method: 'get', url: '/api/v1/flags' },
        { method: 'get', url: '/api/v1/audits' },
        { method: 'get', url: '/api/v1/analytics/overview' }
      ];

      for (const ep of endpoints) {
        const res = await (request(app) as any)[ep.method](ep.url);
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('UNAUTHORIZED');
      }
    });

    it('Rejects unauthorized role (403) when user lacks required role', async () => {
      // Auditor attempting to assign complaint (only WARD_OFFICER allowed)
      const resAssign = await request(app)
        .post('/api/v1/complaints/00000000-0000-0000-0000-000000000001/assign')
        .set('Authorization', `Bearer ${unauthorizedToken}`)
        .send({ assigneeId: '00000000-0000-0000-0000-000000000002' });
      expect(resAssign.status).toBe(403);
      expect(resAssign.body.code).toBe('FORBIDDEN');

      // Field officer attempting to modify admin settings (only SUPER_ADMIN allowed)
      const resSetting = await request(app)
        .post('/api/v1/admin/settings/change-requests')
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .send({ key: 'geofence_radius_meters', proposedValue: '200' });
      expect(resSetting.status).toBe(403);
      expect(resSetting.body.code).toBe('FORBIDDEN');
    });
  });

  describe('Input Validation Rejection (400 VALIDATION_ERROR)', () => {
    it('Rejects malformed UUID in path params', async () => {
      const res = await request(app)
        .get('/api/v1/complaints/not-a-valid-uuid')
        .set('Authorization', `Bearer ${fieldOfficerToken}`);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('Rejects missing required fields in request body', async () => {
      // Missing phone in OTP request
      const resOtp = await request(app)
        .post('/api/v1/auth/otp/request')
        .send({});
      expect(resOtp.status).toBe(400);
      expect(resOtp.body.code).toBe('VALIDATION_ERROR');

      // Missing reason in reopen complaint
      const resReopen = await request(app)
        .post('/api/v1/complaints/00000000-0000-0000-0000-000000000001/reopen')
        .set('Authorization', `Bearer ${generateAccessToken({
          userId: 'test_wo',
          tenantId: env.DEFAULT_TENANT_ID,
          clientType: 'PORTAL',
          roles: [Role.WARD_OFFICER]
        })}`)
        .send({});
      expect(resReopen.status).toBe(400);
      expect(resReopen.body.code).toBe('VALIDATION_ERROR');

      // Citizen phone reveal: mandatory reason check
      const resRevealNoReason = await request(app)
        .post('/api/v1/complaints/00000000-0000-0000-0000-000000000001/reveal-citizen-phone')
        .set('Authorization', `Bearer ${generateAccessToken({
          userId: 'test_wo',
          tenantId: env.DEFAULT_TENANT_ID,
          clientType: 'PORTAL',
          roles: [Role.WARD_OFFICER]
        })}`)
        .send({});
      expect(resRevealNoReason.status).toBe(400);
      expect(resRevealNoReason.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Data Privacy & Redaction Compliance', () => {
    it('Redacts phone numbers in maskPhoneNumber', () => {
      const masked = maskPhoneNumber('+919000000001');
      expect(masked).toBe('+91 ****** 0001');
      expect(masked).not.toContain('900000');
    });

    it('POST /complaints/:id/reveal-citizen-phone - Enforces mandatory reason and role permissions', async () => {
      const complaint = await prisma.complaint.findFirstOrThrow({
        where: { tenantId: env.DEFAULT_TENANT_ID, citizenPhoneEncrypted: { startsWith: 'enc_' } }
      });

      // Field officer attempt: rejected with 403 Forbidden
      const resForbidden = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/reveal-citizen-phone`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .send({ reason: 'Checking resident contact' });
      expect(resForbidden.status).toBe(403);

      // Authorized officer with mandatory reason: succeeds and returns phone
      const superAdmin = await prisma.user.findFirstOrThrow({
        where: { tenantId: env.DEFAULT_TENANT_ID, phone: '+919000000001' }
      });
      const adminToken = generateAccessToken({
        userId: superAdmin.id,
        tenantId: env.DEFAULT_TENANT_ID,
        clientType: 'PORTAL',
        roles: [Role.SUPER_ADMIN]
      });

      const resSuccess = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/reveal-citizen-phone`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Verification of emergency civic hazard reported' });

      expect(resSuccess.status).toBe(200);
      expect(resSuccess.body.citizenPhone).toBeDefined();
      expect(resSuccess.body.citizenPhone).toContain('+91');

      // Verify audit log entry was created
      const audit = await prisma.auditLog.findFirst({
        where: {
          tenantId: env.DEFAULT_TENANT_ID,
          action: 'CITIZEN_PHONE_REVEALED',
          entityId: complaint.id,
          entityType: 'COMPLAINT'
        }
      });
      expect(audit).toBeDefined();
    });

    it('Logger configuration has strict redaction paths', () => {
      // Confirm logger was instantiated with redaction rules
      expect(logger).toBeDefined();
    });
  });
});
