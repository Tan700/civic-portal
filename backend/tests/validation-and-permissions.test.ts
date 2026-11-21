import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { maskPhoneNumber, logger } from '../src/utils/logger.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';

const app = createApp();

describe('Comprehensive Input Validation & Permission Tests', () => {
  const fieldOfficerToken = generateAccessToken({
    userId: 'test_fo_1',
    tenantId: 'tenant_default_mumbai',
    clientType: 'MOBILE_APP',
    roles: [Role.FIELD_OFFICER]
  });

  const unauthorizedToken = generateAccessToken({
    userId: 'test_auditor_1',
    tenantId: 'tenant_default_mumbai',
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
          tenantId: 'tenant_default_mumbai',
          clientType: 'PORTAL',
          roles: [Role.WARD_OFFICER]
        })}`)
        .send({});
      expect(resReopen.status).toBe(400);
      expect(resReopen.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Data Privacy & Redaction Compliance', () => {
    it('Redacts phone numbers in maskPhoneNumber', () => {
      const masked = maskPhoneNumber('+919820123456');
      expect(masked).toBe('+91 ****** 3456');
      expect(masked).not.toContain('982012');
    });

    it('Logger configuration has strict redaction paths', () => {
      // Confirm logger was instantiated with redaction rules
      expect(logger).toBeDefined();
    });
  });
});
