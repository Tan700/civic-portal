import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';
import { env } from '../src/config/env.js';

const app = createApp();

describe('Central Scope Layer & Isolation Tests', () => {
  let tenantId: string;
  let wardAId: string;
  let wardBId: string;
  let complaintWardA: any;
  let complaintWardB: any;

  let wardOfficerAToken: string;
  let wardOfficerBToken: string;
  let commissionerToken: string;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;

    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    const wardB = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-201' } });
    wardAId = wardA.id;
    wardBId = wardB.id;

    // Ward Officer A
    const userA = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000101' } });
    wardOfficerAToken = generateAccessToken({
      userId: userA.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    // Ward Officer B
    const userB = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000102' } });
    wardOfficerBToken = generateAccessToken({
      userId: userB.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });
    expect(wardOfficerBToken).toBeDefined();

    // Commissioner
    const commUser = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000002' } });
    commissionerToken = generateAccessToken({
      userId: commUser.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.COMMISSIONER]
    });

    complaintWardA = await prisma.complaint.findFirstOrThrow({ where: { tenantId, wardNodeId: wardAId } });

    // Create a complaint in Ward B
    const cat = await prisma.category.findFirstOrThrow({ where: { tenantId } });
    const sub = await prisma.subtype.findFirstOrThrow({ where: { tenantId } });
    complaintWardB = await prisma.complaint.upsert({
      where: { tenantId_number: { tenantId, number: 'CMP-TEST-WARDB-01' } },
      update: {},
      create: {
        tenantId,
        number: 'CMP-TEST-WARDB-01',
        citizenReference: 'CIT-WARDB-01',
        citizenPhoneMasked: '+91 ****** 0302',
        citizenPhoneEncrypted: 'enc_9000000302',
        categoryId: cat.id,
        subtypeId: sub.id,
        departmentId: sub.departmentId,
        wardNodeId: wardBId,
        description: 'Test complaint strictly inside Ward B',
        addressText: 'Kadamba Ring Road, Neelanchal',
        latitude: 19.1225,
        longitude: 73.0125,
        currentStatus: 'SUBMITTED'
      }
    });
  });

  it('Cross-Ward Isolation: Ward Officer A CANNOT view complaints in Ward B', async () => {
    // Officer A requests complaint in Ward B
    const res = await request(app)
      .get(`/api/v1/complaints/${complaintWardB.id}`)
      .set('Authorization', `Bearer ${wardOfficerAToken}`)
      .set('x-assigned-wards', wardAId);

    // Must be rejected by Central Scope Layer with 403 Forbidden!
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(res.body.message).toContain('FORBIDDEN_WARD');
  });

  it('Ward Officer A CAN view complaints in Ward A', async () => {
    const res = await request(app)
      .get(`/api/v1/complaints/${complaintWardA.id}`)
      .set('Authorization', `Bearer ${wardOfficerAToken}`)
      .set('x-assigned-wards', wardAId);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(complaintWardA.id);
  });

  it('City-wide scope: Commissioner can view complaints in both Ward A and Ward B', async () => {
    const resA = await request(app)
      .get(`/api/v1/complaints/${complaintWardA.id}`)
      .set('Authorization', `Bearer ${commissionerToken}`);
    expect(resA.status).toBe(200);

    const resB = await request(app)
      .get(`/api/v1/complaints/${complaintWardB.id}`)
      .set('Authorization', `Bearer ${commissionerToken}`);
    expect(resB.status).toBe(200);
  });

  it('Cross-Tenant Isolation: User from Tenant B cannot access Tenant A complaints', async () => {
    const crossTenantToken = generateAccessToken({
      userId: 'user_foreign_tenant',
      tenantId: 'tenant_other_indradhanu',
      clientType: 'PORTAL',
      roles: [Role.COMMISSIONER]
    });

    const res = await request(app)
      .get(`/api/v1/complaints/${complaintWardA.id}`)
      .set('Authorization', `Bearer ${crossTenantToken}`);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(res.body.message).toContain('FORBIDDEN_CROSS_TENANT');
  });
});
