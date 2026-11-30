import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';
import { env } from '../src/config/env.js';

const app = createApp();

describe('Analytics, Admin, Reports & Bot Integrations', () => {
  let tenantId: string;
  let adminToken: string;
  let wardNodeId: string;
  let botCreatedComplaintId: string;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;
    const admin = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000001' } });
    adminToken = generateAccessToken({
      userId: admin.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.SUPER_ADMIN]
    });

    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    wardNodeId = wardA.id;
  });

  it('GET /analytics/overview - Returns KPI statistics and ageing buckets', async () => {
    const res = await request(app)
      .get('/api/v1/analytics/overview')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.kpis).toBeDefined();
    expect(res.body.ageingBuckets).toBeDefined();
  });

  it('GET /admin/settings - Lists all system settings including TBD configurations', async () => {
    const res = await request(app)
      .get('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    const keys = res.body.map((s: any) => s.key);
    expect(keys).toContain('geofence_radius_meters');
    expect(keys).toContain('max_forward_count');
    expect(keys).toContain('sla_clock_start_trigger');
  });

  it('POST /admin/settings/change-requests - Proposes setting change requiring approval', async () => {
    const res = await request(app)
      .post('/api/v1/admin/settings/change-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        key: 'geofence_radius_meters',
        proposedValue: '150'
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe('PENDING');

    // Approve the change request
    const approveRes = await request(app)
      .post(`/api/v1/admin/settings/change-requests/${res.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE' });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.success).toBe(true);

    // Restore original setting so other parallel tests are unaffected
    await prisma.configSetting.update({
      where: { tenantId_key: { tenantId, key: 'geofence_radius_meters' } },
      data: { value: '100' }
    });
  });

  it('POST /reports & GET /reports/:id/download - Generates and downloads reports', async () => {
    const createRes = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'SLA_SUMMARY',
        format: 'PDF',
        language: 'en'
      });

    expect(createRes.status).toBe(202);
    expect(createRes.body.reportId).toBeDefined();

    const downloadRes = await request(app)
      .get(`/api/v1/reports/${createRes.body.reportId}/download`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(downloadRes.status).toBe(200);
  });

  it('POST /integrations/bot/complaints - Creates complaint from WhatsApp bot', async () => {
    const res = await request(app)
      .post('/api/v1/integrations/bot/complaints')
      .send({
        citizenPhone: '+919000000999',
        categoryCode: 'SANITATION',
        subtypeCode: 'GARBAGE_DUMP',
        description: 'Large waste mound blocking pedestrian walk',
        addressText: 'Near Sunrise Arcade, Kadamba Circle, Neelanchal',
        latitude: 19.120,
        longitude: 73.010,
        wardNodeId
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.number).toBeDefined();
    botCreatedComplaintId = res.body.id;
  });

  it('POST /integrations/bot/citizen-confirmation - Citizen reports issue NOT fixed reopens complaint and flags resolver', async () => {
    const res = await request(app)
      .post('/api/v1/integrations/bot/citizen-confirmation')
      .send({
        complaintId: botCreatedComplaintId,
        fixed: false,
        comment: 'Waste was only half collected'
      });

    expect(res.status).toBe(200);
    expect(res.body.reopened).toBe(true);

    // Verify flag was created
    const flag = await prisma.integrityFlag.findFirst({
      where: {
        tenantId,
        complaintId: botCreatedComplaintId,
        type: 'CITIZEN_REJECTED_RESOLUTION'
      }
    });
    expect(flag).toBeDefined();
  });
});
