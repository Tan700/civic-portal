import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('Auth & Identity Module', () => {
  let validToken: string;
  let refreshToken: string;

  it('POST /api/v1/auth/otp/request - should validate phone and dispatch OTP', async () => {
    // Input validation: invalid phone
    const resBad = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: '123' });
    expect(resBad.status).toBe(400);
    expect(resBad.body.code).toBe('VALIDATION_ERROR');

    // Valid phone
    const resGood = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: '+919800000101' });
    expect(resGood.status).toBe(200);
    expect(resGood.body.success).toBe(true);
  });

  it('POST /api/v1/auth/otp/verify - should verify OTP and return tokens', async () => {
    // Bad code
    const resFail = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({
        phone: '+919800000101',
        code: '000000',
        clientType: 'PORTAL'
      });
    expect(resFail.status).toBe(401);

    // Correct code
    const resSuccess = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({
        phone: '+919800000101',
        code: '123456',
        clientType: 'PORTAL'
      });
    expect(resSuccess.status).toBe(200);
    expect(resSuccess.body.accessToken).toBeDefined();
    expect(resSuccess.body.refreshToken).toBeDefined();
    expect(resSuccess.body.user.phoneMasked).toContain('******');

    validToken = resSuccess.body.accessToken;
    refreshToken = resSuccess.body.refreshToken;
  });

  it('POST /api/v1/auth/refresh - should rotate refresh token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeDefined();
  });

  it('GET /api/v1/me - should return authenticated user profile', async () => {
    // Without token
    const resUnauth = await request(app).get('/api/v1/me');
    expect(resUnauth.status).toBe(401);

    // With token
    const resAuth = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${validToken}`);
    expect(resAuth.status).toBe(200);
    expect(resAuth.body.assignments).toBeDefined();
  });

  it('PATCH /api/v1/me/preferences - should update language preference', async () => {
    const res = await request(app)
      .patch('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${validToken}`)
      .send({ language: 'mr' });
    expect(res.status).toBe(200);
    expect(res.body.language).toBe('mr');
  });

  it('POST /api/v1/devices/register - should register device', async () => {
    const res = await request(app)
      .post('/api/v1/devices/register')
      .set('Authorization', `Bearer ${validToken}`)
      .send({
        fingerprint: 'TEST_DEVICE_FINGERPRINT_123',
        model: 'Pixel 8',
        osVersion: 'Android 14'
      });
    expect(res.status).toBe(200);
    expect(res.body.deviceId).toBeDefined();
  });
});
