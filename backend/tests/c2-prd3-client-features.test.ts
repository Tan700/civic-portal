import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { Role, ComplaintStatus, DeviceStatus, FlagStatus } from '@prisma/client';
import { generateAccessToken, generateRefreshToken } from '../src/security/auth.js';
import {
  getHoldReasons,
  getCannotResolveReasons,
  getClosureReasons,
  getReopenReasons
} from '../src/config/settings.js';

function generateTokens(payload: {
  userId: string;
  tenantId: string;
  phone?: string;
  roles: (string | Role)[];
  clientType: 'PORTAL' | 'MOBILE_APP';
  deviceId?: string;
}) {
  const tokenPayload = {
    userId: payload.userId,
    tenantId: payload.tenantId,
    clientType: payload.clientType,
    roles: payload.roles.map(String),
    deviceId: payload.deviceId
  };
  return {
    accessToken: generateAccessToken(tokenPayload),
    refreshToken: generateRefreshToken(tokenPayload)
  };
}
import { validateNotificationParams, createInAppNotification } from '../src/modules/notifications/notificationsController.js';
import { resetBrandingRateLimits } from '../src/modules/config/configController.js';
import { REDACTION_PATHS } from '../src/utils/logger.js';

const app = createApp();

describe('PRD 3 & Section 8 Client Endpoints & Security Enhancements', () => {
  const tenantId = 'tenant_default_neelanchal';
  let superAdminUser: any;
  let wardOfficerUser: any;
  let fieldOfficerUser: any;
  let ward101: any;
  let ward102: any;

  let portalWardOfficerToken: string;
  let appFieldOfficerToken: string;
  let approvedDeviceId: string;

  beforeAll(async () => {
    superAdminUser = await prisma.user.findFirst({
      where: { tenantId, phone: '+919000000001' }
    });
    wardOfficerUser = await prisma.user.findFirst({
      where: { tenantId, phone: '+919000000101' }
    });
    fieldOfficerUser = await prisma.user.findFirst({
      where: { tenantId, phone: '+919000000201' }
    });

    ward101 = await prisma.orgNode.findFirst({
      where: { tenantId, code: 'WARD-101' }
    });
    ward102 = await prisma.orgNode.findFirst({
      where: { tenantId, code: 'WARD-102' }
    });

    // Create a registered approved device for fieldOfficerUser
    const approvedDevice = await prisma.device.create({
      data: {
        tenantId,
        userId: fieldOfficerUser.id,
        fingerprint: `test-approved-${Date.now()}`,
        model: 'Pixel 7',
        status: DeviceStatus.APPROVED,
        lastSeenAt: new Date(Date.now() - 120000) // 2 mins ago
      }
    });
    approvedDeviceId = approvedDevice.id;

    const portalTokens = generateTokens({
      userId: wardOfficerUser.id,
      tenantId,
      phone: wardOfficerUser.phone,
      roles: [Role.WARD_OFFICER],
      clientType: 'PORTAL'
    });
    portalWardOfficerToken = portalTokens.accessToken;

    const appTokens = generateTokens({
      userId: fieldOfficerUser.id,
      tenantId,
      phone: fieldOfficerUser.phone,
      roles: [Role.FIELD_OFFICER],
      clientType: 'MOBILE_APP',
      deviceId: approvedDeviceId
    });
    appFieldOfficerToken = appTokens.accessToken;
  });

  beforeEach(() => {
    resetBrandingRateLimits();
  });

  // ==========================================
  // 1. Whitelist Test & Client Config
  // ==========================================
  describe('GET /api/v1/config/client & Whitelist', () => {
    it('should return strictly the whitelisted keys without circular validation', async () => {
      // Expected literal keys
      const expectedKeys = [
        'allowedUploadMimeTypes',
        'geofenceRadiusMeters',
        'maxForwardCount',
        'maxHoldDurationDays',
        'maxUploadSizeBytes',
        'minTimeOnSiteSeconds',
        'sessionTimeoutSeconds'
      ].sort();

      const res = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
      const returnedKeys = Object.keys(res.body).sort();
      expect(returnedKeys).toEqual(expectedKeys);
      expect(res.body.geofenceRadiusMeters).toBeGreaterThan(0);
      expect(res.body.minTimeOnSiteSeconds).toBeDefined();
    });

    it('should never expose secret-like settings even if present in the settings table', async () => {
      // Insert a setting named like a secret
      await prisma.configSetting.upsert({
        where: { tenantId_key: { tenantId, key: 'webhook_secret_test' } },
        update: { value: 'super-secret-key-12345' },
        create: {
          tenantId,
          key: 'webhook_secret_test',
          value: 'super-secret-key-12345',
          description: 'Secret test setting'
        }
      });

      const res = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.webhook_secret_test).toBeUndefined();
      expect(res.body.webhookSecretTest).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('super-secret-key-12345');
    });

    it('should set caching headers and return 304 on matching ETag', async () => {
      const res1 = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res1.status).toBe(200);
      const etag = res1.headers['etag'];
      expect(etag).toBeDefined();
      expect(res1.headers['cache-control']).toContain('private');

      const res2 = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('If-None-Match', etag);

      expect(res2.status).toBe(304);
      expect(res2.text).toBe('');
    });
  });

  // ==========================================
  // 2. Pending and Revoked Devices Access Control
  // ==========================================
  describe('Pending & Revoked Devices Access Control', () => {
    let pendingDeviceId: string;
    let pendingToken: string;
    let refreshToken: string;

    beforeAll(async () => {
      const pendingDevice = await prisma.device.create({
        data: {
          tenantId,
          userId: fieldOfficerUser.id,
          fingerprint: `test-pending-${Date.now()}`,
          model: 'Pixel 7',
          status: DeviceStatus.PENDING
        }
      });
      pendingDeviceId = pendingDevice.id;

      const tokens = generateTokens({
        userId: fieldOfficerUser.id,
        tenantId,
        phone: fieldOfficerUser.phone,
        roles: [Role.FIELD_OFFICER],
        clientType: 'MOBILE_APP',
        deviceId: pendingDeviceId
      });
      pendingToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
    });

    it('pending device can call GET /devices/me', async () => {
      const res = await request(app)
        .get('/api/v1/devices/me')
        .set('Authorization', `Bearer ${pendingToken}`);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(pendingDeviceId);
      expect(res.body.status).toBe(DeviceStatus.PENDING);
      expect(res.body.fcmToken).toBeUndefined();
    });

    it('pending device can refresh tokens and logout', async () => {
      const resRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken });

      expect(resRefresh.status).toBe(200);
      expect(resRefresh.body.accessToken).toBeDefined();

      const resLogout = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${pendingToken}`);

      expect(resLogout.status).toBe(200);
      expect(resLogout.body.success).toBe(true);
    });

    it('pending device is rejected on operational endpoints with DEVICE_PENDING_APPROVAL', async () => {
      const resComplaints = await request(app)
        .get('/api/v1/complaints')
        .set('Authorization', `Bearer ${pendingToken}`);

      expect(resComplaints.status).toBe(403);
      expect(resComplaints.body.code).toBe('DEVICE_PENDING_APPROVAL');

      const resConfig = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${pendingToken}`);

      expect(resConfig.status).toBe(403);
      expect(resConfig.body.code).toBe('DEVICE_PENDING_APPROVAL');

      const resNotifications = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${pendingToken}`);

      expect(resNotifications.status).toBe(403);
      expect(resNotifications.body.code).toBe('DEVICE_PENDING_APPROVAL');
    });

    it('approved device succeeds on operational endpoints', async () => {
      const res = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${appFieldOfficerToken}`);

      expect(res.status).toBe(200);
    });

    it('revoked device is rejected on its next call with DEVICE_REVOKED', async () => {
      // Revoke the approved device in DB
      await prisma.device.update({
        where: { id: approvedDeviceId },
        data: { status: DeviceStatus.REVOKED }
      });

      const res = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${appFieldOfficerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEVICE_REVOKED');

      // Restore to APPROVED for remaining tests
      await prisma.device.update({
        where: { id: approvedDeviceId },
        data: { status: DeviceStatus.APPROVED }
      });
    });

    it('rejects request with 401 DEVICE_NOT_FOUND if token contains non-existent deviceId', async () => {
      const missingDeviceToken = generateTokens({
        userId: fieldOfficerUser.id,
        tenantId,
        phone: fieldOfficerUser.phone,
        roles: [Role.FIELD_OFFICER],
        clientType: 'MOBILE_APP',
        deviceId: '00000000-0000-0000-0000-000000000000'
      }).accessToken;

      const res = await request(app)
        .get('/api/v1/devices/me')
        .set('Authorization', `Bearer ${missingDeviceToken}`);

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('DEVICE_NOT_FOUND');
    });

    it('revoked device cannot refresh tokens and receives 403 DEVICE_REVOKED (invalidating existing refresh token)', async () => {
      const tempDevice = await prisma.device.create({
        data: {
          tenantId,
          userId: fieldOfficerUser.id,
          fingerprint: `test-revoked-${Date.now()}`,
          model: 'Pixel 6',
          status: DeviceStatus.APPROVED
        }
      });

      const tempTokens = generateTokens({
        userId: fieldOfficerUser.id,
        tenantId,
        phone: fieldOfficerUser.phone,
        roles: [Role.FIELD_OFFICER],
        clientType: 'MOBILE_APP',
        deviceId: tempDevice.id
      });

      // Revoke the device
      await prisma.device.update({
        where: { id: tempDevice.id },
        data: { status: DeviceStatus.REVOKED }
      });

      // Attempting to refresh using existing refresh token must fail
      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tempTokens.refreshToken });

      expect(refreshRes.status).toBe(403);
      expect(refreshRes.body.code).toBe('DEVICE_REVOKED');
    });

    it('portal token without deviceId is completely unaffected by device checks', async () => {
      const res = await request(app)
        .get('/api/v1/config/client')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
    });

    it('allowlist for pending devices works under real mounted paths and normalizes query strings', async () => {
      const res = await request(app)
        .get('/api/v1/devices/me?extraParam=1')
        .set('Authorization', `Bearer ${pendingToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe(DeviceStatus.PENDING);
    });
  });

  // ==========================================
  // 3. FCM Push Token and Device Identity
  // ==========================================
  describe('FCM Token Registration & Identity', () => {
    it('portal tokens get 403 when attempting to register FCM token', async () => {
      const res = await request(app)
        .post('/api/v1/devices/fcm-token')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .send({ fcmToken: 'fcm_test_token_12345' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('rejects a body deviceId that does not match the authenticated session', async () => {
      const res = await request(app)
        .post('/api/v1/devices/fcm-token')
        .set('Authorization', `Bearer ${appFieldOfficerToken}`)
        .send({
          deviceId: '00000000-0000-0000-0000-000000000000',
          fcmToken: 'fcm_test_token_12345'
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('DEVICE_MISMATCH');
    });

    it('registers token for session device without returning the token in response', async () => {
      const uniqueFcm = `fcm_token_device_a_${Date.now()}`;
      const res = await request(app)
        .post('/api/v1/devices/fcm-token')
        .set('Authorization', `Bearer ${appFieldOfficerToken}`)
        .send({ fcmToken: uniqueFcm });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.registeredAt).toBeDefined();
      expect(res.body.fcmToken).toBeUndefined();

      // Check DB
      const device = await prisma.device.findUnique({ where: { id: approvedDeviceId } });
      expect(device?.fcmToken).toBe(uniqueFcm);

      // Verify GET /devices/me never returns fcmToken
      const meRes = await request(app)
        .get('/api/v1/devices/me')
        .set('Authorization', `Bearer ${appFieldOfficerToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.fcmToken).toBeUndefined();
    });

    it('clears token from any other record when registered on a new device (uniqueness)', async () => {
      const sharedToken = `fcm_shared_unique_${Date.now()}`;

      // Create Device 1 with this token
      const dev1 = await prisma.device.create({
        data: {
          tenantId,
          userId: fieldOfficerUser.id,
          fingerprint: `fingerprint-1-${Date.now()}`,
          model: 'Pixel 7',
          status: DeviceStatus.APPROVED,
          fcmToken: sharedToken
        }
      });

      // Now register that token from Device 2 (approvedDeviceId)
      const res = await request(app)
        .post('/api/v1/devices/fcm-token')
        .set('Authorization', `Bearer ${appFieldOfficerToken}`)
        .send({ fcmToken: sharedToken });

      expect(res.status).toBe(200);

      // Verify dev1 has token cleared
      const updatedDev1 = await prisma.device.findUnique({ where: { id: dev1.id } });
      expect(updatedDev1?.fcmToken).toBeNull();

      // Verify approvedDeviceId holds the token
      const updatedDev2 = await prisma.device.findUnique({ where: { id: approvedDeviceId } });
      expect(updatedDev2?.fcmToken).toBe(sharedToken);
    });

    it('user B cannot set push token on user A device', async () => {
      const userB = await prisma.user.create({
        data: {
          tenantId,
          phone: `+9198888${Math.floor(10000 + Math.random() * 90000)}`,
          name: 'Field Officer B',
          language: 'en'
        }
      });

      const userBDevice = await prisma.device.create({
        data: {
          tenantId,
          userId: userB.id,
          fingerprint: `fingerprint-b-${Date.now()}`,
          model: 'Galaxy S21',
          status: DeviceStatus.APPROVED
        }
      });

      const userBToken = generateTokens({
        userId: userB.id,
        tenantId,
        phone: userB.phone,
        roles: [Role.FIELD_OFFICER],
        clientType: 'MOBILE_APP',
        deviceId: userBDevice.id
      }).accessToken;

      const res = await request(app)
        .post('/api/v1/devices/fcm-token')
        .set('Authorization', `Bearer ${userBToken}`)
        .send({
          deviceId: approvedDeviceId,
          fcmToken: `fcm_stolen_token_${Date.now()}`
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('DEVICE_MISMATCH');
    });

    it('redacts fcmToken in logger', () => {
      expect(REDACTION_PATHS).toContain('req.body.fcmToken');
      expect(REDACTION_PATHS).toContain('req.body.fcm_token');
    });
  });

  // ==========================================
  // 4. Reason Lists Validation & Safe Fallback
  // ==========================================
  describe('Reason Lists Validation & Safe Fallback', () => {
    let testComplaint: any;

    beforeAll(async () => {
      // Find a category and subtype
      const subtype = await prisma.subtype.findFirst({ where: { tenantId } });
      const dept = await prisma.department.findFirst({ where: { tenantId } });

      testComplaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `TST-REASON-${Date.now()}`,
          citizenReference: `CR-${Date.now()}`,
          citizenPhoneMasked: '+91 ****** 9999',
          citizenPhoneEncrypted: 'enc_9888899999',
          categoryId: subtype!.categoryId,
          subtypeId: subtype!.id,
          departmentId: dept!.id,
          description: 'Reason test complaint',
          addressText: 'Kadamba Circle',
          latitude: 19.01,
          longitude: 73.01,
          wardNodeId: ward101.id,
          currentOwnerId: fieldOfficerUser.id,
          currentStatus: ComplaintStatus.ASSIGNED,
          forwardCount: 0
        }
      });
    });

    it('rejects unknown reason code for hold with INVALID_REASON_CODE', async () => {
      const res = await request(app)
        .post(`/api/v1/complaints/${testComplaint.id}/hold`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({
          reason: 'BOGUS_NON_EXISTENT_HOLD_REASON',
          holdUntil: new Date(Date.now() + 86400000).toISOString()
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_REASON_CODE');
      expect(res.body.message).toContain('Allowed codes');
    });

    it('accepts valid configured reason code for hold', async () => {
      const configuredReasons = await getHoldReasons(prisma, tenantId);
      const validReason = configuredReasons[0];

      const res = await request(app)
        .post(`/api/v1/complaints/${testComplaint.id}/hold`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({
          reason: validReason,
          holdUntil: new Date(Date.now() + 86400000).toISOString()
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe(ComplaintStatus.ON_HOLD);

      // Resume complaint back to ASSIGNED for subsequent tests
      await request(app)
        .post(`/api/v1/complaints/${testComplaint.id}/resume`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id);
    });

    it('accepts reasonCode and note in hold complaint request body', async () => {
      const configuredReasons = await getHoldReasons(prisma, tenantId);
      const validReason = configuredReasons[0];

      const res = await request(app)
        .post(`/api/v1/complaints/${testComplaint.id}/hold`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({
          reasonCode: validReason,
          note: 'Awaiting specialized repair team'
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe(ComplaintStatus.ON_HOLD);

      // Resume complaint back to ASSIGNED
      await request(app)
        .post(`/api/v1/complaints/${testComplaint.id}/resume`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id);
    });

    it('rejects unknown reason code for cannot-resolve with INVALID_REASON_CODE', async () => {
      const res = await request(app)
        .post(`/api/v1/complaints/${testComplaint.id}/cannot-resolve`)
        .set('Authorization', `Bearer ${appFieldOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({
          reason: 'BOGUS_CANNOT_RESOLVE_REASON',
          note: 'Cannot fix this'
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_REASON_CODE');
    });

    it('enforces canonical reasonCode and deprecated reason fallback across hold, cannot-resolve, close, and reopen', async () => {
      const [cannotResolveReasons, closureReasons, reopenReasons] = await Promise.all([
        getCannotResolveReasons(prisma, tenantId),
        getClosureReasons(prisma, tenantId),
        getReopenReasons(prisma, tenantId)
      ]);
      const subtype = await prisma.subtype.findFirstOrThrow({ where: { tenantId } });
      const dept = await prisma.department.findFirstOrThrow({ where: { tenantId } });

      // 1. Missing both reasonCode and reason -> 400 VALIDATION_ERROR on hold, cannot-resolve, close, reopen
      for (const [endpoint, body, token] of [
        ['hold', {}, portalWardOfficerToken],
        ['cannot-resolve', {}, appFieldOfficerToken],
        ['close', { closureType: 'CLOSED_FAKE' }, portalWardOfficerToken],
        ['reopen', {}, portalWardOfficerToken]
      ] as const) {
        const missingRes = await request(app)
          .post(`/api/v1/complaints/${testComplaint.id}/${endpoint}`)
          .set('Authorization', `Bearer ${token}`)
          .set('x-assigned-wards', ward101.id)
          .send(body);
        expect(missingRes.status).toBe(400);
        expect(missingRes.body.code).toBe('VALIDATION_ERROR');
      }

      // 2. cannot-resolve accepts canonical reasonCode
      const cannotResolveComplaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `TST-CR-CODE-${Date.now()}`,
          citizenReference: `CR-CODE-${Date.now()}`,
          citizenPhoneMasked: '+91 ****** 9998',
          citizenPhoneEncrypted: 'enc_9888899998',
          categoryId: subtype.categoryId,
          subtypeId: subtype.id,
          departmentId: dept.id,
          description: 'Cannot resolve reasonCode test',
          addressText: 'Kadamba Circle',
          latitude: 19.01,
          longitude: 73.01,
          wardNodeId: ward101.id,
          currentOwnerId: fieldOfficerUser.id,
          currentStatus: ComplaintStatus.ASSIGNED,
          forwardCount: 0
        }
      });

      const crSuccess = await request(app)
        .post(`/api/v1/complaints/${cannotResolveComplaint.id}/cannot-resolve`)
        .set('Authorization', `Bearer ${appFieldOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({ reasonCode: cannotResolveReasons[0], note: 'Blocked gate' });
      expect(crSuccess.status).toBe(200);
      expect(crSuccess.body.status).toBe(ComplaintStatus.SUBMITTED);

      // 3. close: invalid reasonCode -> INVALID_REASON_CODE; canonical reasonCode -> 200; deprecated reason -> 200
      const commissionerToken = generateTokens({
        userId: superAdminUser.id,
        tenantId,
        phone: superAdminUser.phone,
        roles: [Role.COMMISSIONER],
        clientType: 'PORTAL'
      }).accessToken;

      const closeBad = await request(app)
        .post(`/api/v1/complaints/${testComplaint.id}/close`)
        .set('Authorization', `Bearer ${commissionerToken}`)
        .send({ closureType: 'CLOSED_FAKE', reasonCode: 'BOGUS_CLOSE_REASON' });
      expect(closeBad.status).toBe(400);
      expect(closeBad.body.code).toBe('INVALID_REASON_CODE');

      const closeComplaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `TST-CLOSE-CODE-${Date.now()}`,
          citizenReference: `CR-CLS-${Date.now()}`,
          citizenPhoneMasked: '+91 ****** 9997',
          citizenPhoneEncrypted: 'enc_9888899997',
          categoryId: subtype.categoryId,
          subtypeId: subtype.id,
          departmentId: dept.id,
          description: 'Close reasonCode test',
          addressText: 'Kadamba Circle',
          latitude: 19.01,
          longitude: 73.01,
          wardNodeId: ward101.id,
          currentStatus: ComplaintStatus.SUBMITTED,
          forwardCount: 0
        }
      });

      const closeCanon = await request(app)
        .post(`/api/v1/complaints/${closeComplaint.id}/close`)
        .set('Authorization', `Bearer ${commissionerToken}`)
        .send({ closureType: 'CLOSED_FAKE', reasonCode: closureReasons[0], note: 'Verified duplicate/fake' });
      expect(closeCanon.status).toBe(200);
      expect(closeCanon.body.status).toBe(ComplaintStatus.CLOSED_FAKE);

      // 4. reopen: invalid reasonCode -> INVALID_REASON_CODE; canonical reasonCode -> 200; deprecated reason -> 200
      const reopenBad = await request(app)
        .post(`/api/v1/complaints/${closeComplaint.id}/reopen`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({ reasonCode: 'BOGUS_REOPEN_REASON' });
      expect(reopenBad.status).toBe(400);
      expect(reopenBad.body.code).toBe('INVALID_REASON_CODE');

      const reopenCanon = await request(app)
        .post(`/api/v1/complaints/${closeComplaint.id}/reopen`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({ reasonCode: reopenReasons[0], note: 'Reopening via canonical reasonCode' });
      expect(reopenCanon.status).toBe(200);
      expect(reopenCanon.body.status).toBe(ComplaintStatus.REOPENED);

      // Deprecated reason alias still works on close & reopen
      const closeDeprecated = await request(app)
        .post(`/api/v1/complaints/${closeComplaint.id}/close`)
        .set('Authorization', `Bearer ${commissionerToken}`)
        .send({ closureType: 'CLOSED_NOT_IN_JURISDICTION', reason: closureReasons[0] });
      expect(closeDeprecated.status).toBe(200);
      expect(closeDeprecated.body.status).toBe(ComplaintStatus.CLOSED_NOT_IN_JURISDICTION);

      const reopenDeprecated = await request(app)
        .post(`/api/v1/complaints/${closeComplaint.id}/reopen`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({ reason: reopenReasons[0] });
      expect(reopenDeprecated.status).toBe(200);
      expect(reopenDeprecated.body.status).toBe(ComplaintStatus.REOPENED);
    });

    it('safely falls back to defaults when stored reason list JSON is malformed without 500 error', async () => {
      // Corrupt the hold_reasons setting in DB
      await prisma.configSetting.upsert({
        where: { tenantId_key: { tenantId, key: 'hold_reasons' } },
        update: { value: '{corrupted_malformed_json: true' },
        create: {
          tenantId,
          key: 'hold_reasons',
          value: '{corrupted_malformed_json: true',
          description: 'Corrupted'
        }
      });

      // GET /reference-data should NOT return 500
      const resRef = await request(app)
        .get('/api/v1/reference-data')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(resRef.status).toBe(200);
      expect(Array.isArray(resRef.body.holdReasons)).toBe(true);
      expect(resRef.body.holdReasons.length).toBeGreaterThan(0);

      // Clean up corrupted setting
      await prisma.configSetting.delete({
        where: { tenantId_key: { tenantId, key: 'hold_reasons' } }
      });
    });

    it('rejects invalid JSON shape on admin settings change request with Zod', async () => {
      const superAdminTokens = generateTokens({
        userId: superAdminUser.id,
        tenantId,
        phone: superAdminUser.phone,
        roles: [Role.SUPER_ADMIN],
        clientType: 'PORTAL'
      });

      // Submit invalid non-string-array payload for hold_reasons
      const res = await request(app)
        .post('/api/v1/admin/settings/change-requests')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({
          settingKey: 'hold_reasons',
          proposedValue: JSON.stringify({ notAnArray: true }),
          reason: 'Testing schema validation'
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  // ==========================================
  // 5. Team Screen Flags Count & Field Officers Lookup
  // ==========================================
  describe('GET /api/v1/wards/:wardId/field-officers', () => {
    it('returns openFlagsCount as a number only, without flag types, severity or evidence', async () => {
      // Add an OPEN flag for fieldOfficerUser
      await prisma.integrityFlag.create({
        data: {
          tenantId,
          type: 'MOCK_LOCATION',
          subjectUserId: fieldOfficerUser.id,
          status: FlagStatus.OPEN,
          evidenceRefs: JSON.stringify({ ref: 'evidence_123' })
        }
      });

      const res = await request(app)
        .get(`/api/v1/wards/${ward101.id}/field-officers`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);

      const officer = res.body.find((o: any) => o.id === fieldOfficerUser.id);
      expect(officer).toBeDefined();
      expect(typeof officer.openFlagsCount).toBe('number');
      expect(officer.openFlagsCount).toBeGreaterThanOrEqual(1);

      // Verify privacy: no types, severity, evidenceRefs, or verdicts returned
      expect(officer.type).toBeUndefined();
      expect(officer.severity).toBeUndefined();
      expect(officer.evidenceRefs).toBeUndefined();
      expect(officer.verdict).toBeUndefined();
      expect(officer.phoneMasked).toContain('******');
    });

    it('completedTodayCount counts RESOLVE actions submitted by the officer today in tenant time zone', async () => {
      // Create a RESOLVE action for today
      await prisma.complaintEvent.create({
        data: {
          tenantId,
          complaintId: (await prisma.complaint.findFirst({ where: { tenantId } }))!.id,
          actorId: fieldOfficerUser.id,
          actorName: fieldOfficerUser.name,
          role: Role.FIELD_OFFICER,
          action: 'RESOLVE',
          createdAt: new Date()
        }
      });

      const res = await request(app)
        .get(`/api/v1/wards/${ward101.id}/field-officers`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
      const officer = res.body.find((o: any) => o.id === fieldOfficerUser.id);
      expect(officer.completedTodayCount).toBeGreaterThanOrEqual(1);
    });

    it('excludes deactivated officers from the lookup', async () => {
      // Create an inactive officer in Ward 101
      const deactivatedUser = await prisma.user.create({
        data: {
          tenantId,
          phone: `+919999${Date.now().toString().slice(-6)}`,
          name: 'Deactivated Officer',
          active: false
        }
      });

      await prisma.userAssignment.create({
        data: {
          tenantId,
          userId: deactivatedUser.id,
          role: Role.FIELD_OFFICER,
          orgNodeId: ward101.id,
          active: true
        }
      });

      const res = await request(app)
        .get(`/api/v1/wards/${ward101.id}/field-officers`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
      const found = res.body.find((o: any) => o.id === deactivatedUser.id);
      expect(found).toBeUndefined();
    });

    it('excludes officers whose only registered devices are all REVOKED', async () => {
      const revokedOnlyOfficer = await prisma.user.create({
        data: {
          tenantId,
          phone: `+919988${Date.now().toString().slice(-6)}`,
          name: 'Revoked Device Officer',
          active: true
        }
      });

      await prisma.userAssignment.create({
        data: {
          tenantId,
          userId: revokedOnlyOfficer.id,
          role: Role.FIELD_OFFICER,
          orgNodeId: ward101.id,
          active: true
        }
      });

      await prisma.device.create({
        data: {
          tenantId,
          userId: revokedOnlyOfficer.id,
          fingerprint: `fingerprint-revoked-${Date.now()}`,
          model: 'Pixel 7',
          status: DeviceStatus.REVOKED
        }
      });

      const res = await request(app)
        .get(`/api/v1/wards/${ward101.id}/field-officers`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
      const found = res.body.find((o: any) => o.id === revokedOnlyOfficer.id);
      expect(found).toBeUndefined();
    });
  });

  // ==========================================
  // 6. Notifications, Language Re-rendering & Privacy
  // ==========================================
  describe('Notifications & Localization', () => {
    let testNotificationId: string;

    it('prevents phone numbers, coordinates, and tokens in notification params', () => {
      expect(() => {
        validateNotificationParams({ phone: '+919876543210' });
      }).toThrow();

      expect(() => {
        validateNotificationParams({ citizenPhone: '9876543210' });
      }).toThrow();

      expect(() => {
        validateNotificationParams({ token: 'eyJhbGciOiJIUzI1Ni...' });
      }).toThrow();

      expect(() => {
        validateNotificationParams({ fcmToken: 'fcm_abcdef123456' });
      }).toThrow();

      expect(() => {
        validateNotificationParams({ latitude: 18.5204 });
      }).toThrow();

      // Clean params should succeed
      expect(() => {
        validateNotificationParams({
          wardName: 'Ward 101',
          complaintNumber: 'CMP-1001',
          categoryName: 'Potholes'
        });
      }).not.toThrow();
    });

    it('creates in-app notification without conflicting with outbox workers', async () => {
      const created = await createInAppNotification({
        tenantId,
        recipientUserId: wardOfficerUser.id,
        type: 'NEW_COMPLAINT',
        params: {
          wardName: 'Ward 101 (Neelam Nagar)',
          complaintNumber: 'CMP-2026-001',
          categoryName: 'Sanitation'
        }
      });

      testNotificationId = created.id;
      expect(created.channel).toBe('IN_APP');
      expect(created.status).toBe('DELIVERED'); // Not PENDING! Outbox workers will never touch it.
    });

    it('renders notification in reader preferred language and re-renders when language changes', async () => {
      // 1. Set language to English
      await prisma.user.update({
        where: { id: wardOfficerUser.id },
        data: { language: 'en' }
      });

      const resEn = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(resEn.status).toBe(200);
      const notifEn = resEn.body.items.find((n: any) => n.id === testNotificationId);
      expect(notifEn).toBeDefined();
      expect(notifEn.title).toContain('New complaint reported in Ward 101');

      // 2. Change language to Marathi via /me/preferences
      const resPref = await request(app)
        .patch('/api/v1/me/preferences')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .send({ language: 'mr' });

      expect(resPref.status).toBe(200);

      // 3. Immediately re-fetch notifications: title and message must be in Marathi!
      const resMr = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(resMr.status).toBe(200);
      const notifMr = resMr.body.items.find((n: any) => n.id === testNotificationId);
      expect(notifMr).toBeDefined();
      expect(notifMr.title).toContain('नवीन तक्रार नोंदवली');

      // Restore language to en
      await prisma.user.update({
        where: { id: wardOfficerUser.id },
        data: { language: 'en' }
      });
    });

    it('falls back to English when a Marathi translation is missing in catalog', async () => {
      // SLA_WARNING has no mr translation in catalog
      const slaNotif = await createInAppNotification({
        tenantId,
        recipientUserId: wardOfficerUser.id,
        type: 'SLA_WARNING',
        params: {
          complaintNumber: 'CMP-SLA-99'
        }
      });

      // User preference is mr
      await prisma.user.update({
        where: { id: wardOfficerUser.id },
        data: { language: 'mr' }
      });

      const res = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(res.status).toBe(200);
      const item = res.body.items.find((n: any) => n.id === slaNotif.id);
      expect(item).toBeDefined();
      expect(item.title).toContain('SLA deadline approaching');

      // Restore to en
      await prisma.user.update({
        where: { id: wardOfficerUser.id },
        data: { language: 'en' }
      });
    });

    it('marks a notification read and read-all marks all unread', async () => {
      const markRes = await request(app)
        .patch(`/api/v1/notifications/${testNotificationId}/read`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(markRes.status).toBe(200);
      expect(markRes.body.success).toBe(true);
      expect(markRes.body.readAt).toBeDefined();

      const readAllRes = await request(app)
        .post('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${portalWardOfficerToken}`);

      expect(readAllRes.status).toBe(200);
      expect(readAllRes.body.success).toBe(true);
    });
  });

  // ==========================================
  // 7. Forward Targets Consistency & Arbitration
  // ==========================================
  describe('Forward Targets & Consistency', () => {
    let fwdComplaint: any;

    beforeAll(async () => {
      const subtype = await prisma.subtype.findFirst({ where: { tenantId } });
      const dept = await prisma.department.findFirst({ where: { tenantId } });

      fwdComplaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `TST-FWD-${Date.now()}`,
          citizenReference: `CR-FWD-${Date.now()}`,
          citizenPhoneMasked: '+91 ****** 8888',
          citizenPhoneEncrypted: 'enc_fwd',
          categoryId: subtype!.categoryId,
          subtypeId: subtype!.id,
          departmentId: dept!.id,
          description: 'Forward target test',
          addressText: 'Amber Zone Crossway',
          latitude: 19.02,
          longitude: 73.02,
          wardNodeId: ward101.id,
          currentStatus: ComplaintStatus.SUBMITTED,
          forwardCount: 0
        }
      });
    });

    it('returns exact destination wards and allows forwarding only to returned targets', async () => {
      // 1. Lookup forward targets for fwdComplaint
      const lookupRes = await request(app)
        .get(`/api/v1/wards/forward-targets?complaintId=${fwdComplaint.id}`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id);

      expect(lookupRes.status).toBe(200);
      expect(lookupRes.body.canForward).toBe(true);
      expect(Array.isArray(lookupRes.body.targets)).toBe(true);

      const targets = lookupRes.body.targets;
      // Current ward (ward101) must NOT be in targets
      expect(targets.find((t: any) => t.id === ward101.id)).toBeUndefined();

      // Target ward102 should be in targets, and target items must NOT include per-item canForward
      const targetWard = targets.find((t: any) => t.id === ward102.id);
      expect(targetWard).toBeDefined();
      expect(targetWard.zoneName).toBeDefined();
      expect(targetWard.canForward).toBeUndefined();
      expect(targets.every((t: any) => !('canForward' in t))).toBe(true);

      // 2. Forwarding to a non-returned target (current ward) must be rejected with 400
      const failRes = await request(app)
        .post(`/api/v1/complaints/${fwdComplaint.id}/forward`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({
          targetWardNodeId: ward101.id, // Current ward!
          reason: 'Attempting invalid forward to same ward'
        });

      expect(failRes.status).toBe(400);
      expect(failRes.body.code).toBe('INVALID_TARGET_WARD');

      // 3. Forwarding to a returned target succeeds
      const successRes = await request(app)
        .post(`/api/v1/complaints/${fwdComplaint.id}/forward`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({
          targetWardNodeId: targetWard.id,
          reason: 'Correct forward to valid destination ward'
        });

      expect(successRes.status).toBe(200);
      expect(successRes.body.success).toBe(true);
    });

    it('matches what forward endpoint accepts when forward limit reached (canForward is false)', async () => {
      const maxFwdComplaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `TST-MAXFWD-${Date.now()}`,
          citizenReference: `CR-MAXFWD-${Date.now()}`,
          citizenPhoneMasked: '+91 ****** 7777',
          citizenPhoneEncrypted: 'enc_maxfwd',
          categoryId: fwdComplaint.categoryId,
          subtypeId: fwdComplaint.subtypeId,
          departmentId: fwdComplaint.departmentId,
          description: 'Max forward test',
          addressText: 'Crossway',
          latitude: 19.02,
          longitude: 73.02,
          wardNodeId: ward101.id,
          currentStatus: ComplaintStatus.SUBMITTED,
          forwardCount: 3
        }
      });

      const lookupRes = await request(app)
        .get(`/api/v1/wards/forward-targets?complaintId=${maxFwdComplaint.id}`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id);

      expect(lookupRes.status).toBe(200);
      expect(lookupRes.body.canForward).toBe(false);
      expect(lookupRes.body.targets.length).toBe(0);

      const fwdRes = await request(app)
        .post(`/api/v1/complaints/${maxFwdComplaint.id}/forward`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({
          targetWardNodeId: ward102.id,
          reason: 'Exceeded forward attempt'
        });

      expect(fwdRes.status).toBe(400);
      expect(fwdRes.body.code).toBe('FORWARD_LIMIT_REACHED');
    });

    it('matches what forward endpoint accepts under arbitration: ward officer cannot forward, zone officer can forward', async () => {
      const arbComplaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `TST-ARB-${Date.now()}`,
          citizenReference: `CR-ARB-${Date.now()}`,
          citizenPhoneMasked: '+91 ****** 6666',
          citizenPhoneEncrypted: 'enc_arb',
          categoryId: fwdComplaint.categoryId,
          subtypeId: fwdComplaint.subtypeId,
          departmentId: fwdComplaint.departmentId,
          description: 'Arbitration forward test',
          addressText: 'Crossway',
          latitude: 19.02,
          longitude: 73.02,
          wardNodeId: ward101.id,
          currentStatus: ComplaintStatus.SUBMITTED,
          isUnderArbitration: true,
          arbitrationNodeId: ward101.parentId,
          forwardCount: 1
        }
      });

      // 1. Ward officer lookup -> canForward: false, targets: []
      const wardLookup = await request(app)
        .get(`/api/v1/wards/forward-targets?complaintId=${arbComplaint.id}`)
        .set('Authorization', `Bearer ${portalWardOfficerToken}`)
        .set('x-assigned-wards', ward101.id);

      expect(wardLookup.status).toBe(200);
      expect(wardLookup.body.canForward).toBe(false);
      expect(wardLookup.body.targets.length).toBe(0);

      // 2. Zone / arbitration authority lookup -> canForward: true, targets: available
      const arbTokens = generateTokens({
        userId: wardOfficerUser.id,
        tenantId,
        phone: wardOfficerUser.phone,
        roles: [Role.COMMISSIONER],
        clientType: 'PORTAL'
      });

      const zoneLookup = await request(app)
        .get(`/api/v1/wards/forward-targets?complaintId=${arbComplaint.id}`)
        .set('Authorization', `Bearer ${arbTokens.accessToken}`)
        .set('x-assigned-wards', `${ward101.id},${ward102.id}`);

      expect(zoneLookup.status).toBe(200);
      expect(zoneLookup.body.canForward).toBe(true);
      expect(zoneLookup.body.targets.length).toBeGreaterThan(0);
    });
  });

  // ==========================================
  // 8. Public Neutral Branding & Proxy Rate Limiting
  // ==========================================
  describe('GET /api/v1/branding & Neutral Identity', () => {
    it('returns neutral placeholder branding without any real entity name or emblem', async () => {
      const res = await request(app).get('/api/v1/branding');

      expect(res.status).toBe(200);
      expect(res.body.corporationNameEn).toBe('Municipal Civic Corporation');
      expect(res.body.logoUrl).toContain('placeholder');
      expect(res.body.primaryColor).toBe('#12355B');
      expect(res.headers['cache-control']).toContain('public');
      expect(res.headers['etag']).toBeDefined();
    });

    it('enforces rate limiting based on client IP', async () => {
      const originalLimit = process.env.BRANDING_RATE_LIMIT_MAX;
      process.env.BRANDING_RATE_LIMIT_MAX = '3';

      try {
        // Request 1, 2, 3 succeed
        expect((await request(app).get('/api/v1/branding')).status).toBe(200);
        expect((await request(app).get('/api/v1/branding')).status).toBe(200);
        expect((await request(app).get('/api/v1/branding')).status).toBe(200);

        // Request 4 exceeded
        const resExceeded = await request(app).get('/api/v1/branding');
        expect(resExceeded.status).toBe(429);
        expect(resExceeded.body.code).toBe('TOO_MANY_REQUESTS');
      } finally {
        process.env.BRANDING_RATE_LIMIT_MAX = originalLimit;
        resetBrandingRateLimits();
      }
    });

    it('spoofed X-Forwarded-For does not bypass rate limiting when trust proxy is off', async () => {
      const originalLimit = process.env.BRANDING_RATE_LIMIT_MAX;
      process.env.BRANDING_RATE_LIMIT_MAX = '2';

      try {
        const r1 = await request(app)
          .get('/api/v1/branding')
          .set('X-Forwarded-For', '10.0.0.1');
        expect(r1.status).toBe(200);

        const r2 = await request(app)
          .get('/api/v1/branding')
          .set('X-Forwarded-For', '10.0.0.2');
        expect(r2.status).toBe(200);

        const r3 = await request(app)
          .get('/api/v1/branding')
          .set('X-Forwarded-For', '10.0.0.3');
        expect(r3.status).toBe(429);
        expect(r3.body.code).toBe('TOO_MANY_REQUESTS');
      } finally {
        process.env.BRANDING_RATE_LIMIT_MAX = originalLimit;
        resetBrandingRateLimits();
      }
    });
  });

  // ==========================================
  // 9. Cross-Tenant Isolation on New Endpoints
  // ==========================================
  describe('Cross-Tenant Isolation on New Endpoints', () => {
    let tenantBUser: any;
    let tenantBToken: string;

    beforeAll(async () => {
      // Create Tenant B
      const tenantB = await prisma.tenant.upsert({
        where: { code: 'TENANT_B_TEST' },
        update: {},
        create: {
          id: 'tenant_b_test_isolated',
          code: 'TENANT_B_TEST',
          name: 'Isolated Corporation B'
        }
      });

      tenantBUser = await prisma.user.upsert({
        where: { tenantId_phone: { tenantId: tenantB.id, phone: '+919888800001' } },
        update: {},
        create: {
          tenantId: tenantB.id,
          phone: '+919888800001',
          name: 'Tenant B Officer',
          language: 'en'
        }
      });

      const tokens = generateTokens({
        userId: tenantBUser.id,
        tenantId: tenantB.id,
        phone: tenantBUser.phone,
        roles: [Role.WARD_OFFICER],
        clientType: 'PORTAL'
      });
      tenantBToken = tokens.accessToken;
    });

    it('Tenant B cannot see Tenant A field officers', async () => {
      const res = await request(app)
        .get(`/api/v1/wards/${ward101.id}/field-officers`)
        .set('Authorization', `Bearer ${tenantBToken}`);

      // Should return 404 since ward101 belongs to Tenant A
      expect(res.status).toBe(404);
    });

    it('Tenant B cannot access or view Tenant A notifications', async () => {
      const res = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${tenantBToken}`);

      expect(res.status).toBe(200);
      expect(res.body.items.length).toBe(0);
    });

    it('Tenant B forward-targets returns only Tenant B wards', async () => {
      const res = await request(app)
        .get('/api/v1/wards/forward-targets')
        .set('Authorization', `Bearer ${tenantBToken}`);

      expect(res.status).toBe(200);
      // None of Tenant A wards can appear
      const foundTenantAWard = res.body.targets.find(
        (t: any) => t.id === ward101.id || t.id === ward102.id
      );
      expect(foundTenantAWard).toBeUndefined();
    });

    it('Tenant B cannot access Tenant A device via GET /devices/me', async () => {
      const tenantBDeviceTokens = generateTokens({
        userId: tenantBUser.id,
        tenantId: 'tenant_b_test_isolated',
        phone: tenantBUser.phone,
        roles: [Role.FIELD_OFFICER],
        clientType: 'MOBILE_APP',
        deviceId: approvedDeviceId // belongs to Tenant A!
      });

      const res = await request(app)
        .get('/api/v1/devices/me')
        .set('Authorization', `Bearer ${tenantBDeviceTokens.accessToken}`);

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('DEVICE_NOT_FOUND');
    });
  });
});
