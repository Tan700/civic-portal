import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role } from '@prisma/client';
import { env } from '../src/config/env.js';

const app = createApp();

describe('Forward Response, Closure Second Approval, and Manual Escalation', () => {
  let tenantId: string;
  let corpNode: any;
  let zoneAmber: any;
  let zoneCrystal: any;
  let ward101: any;
  let ward102: any;
  let ward201: any;
  let category: any;
  let subtype: any;

  // Users and tokens
  let ward101OfficerAToken: string;
  let ward101OfficerAId: string;
  let ward101OfficerBToken: string;
  let ward102OfficerToken: string;
  let ward201OfficerToken: string;
  let amberZoneOfficerToken: string;
  let crystalZoneOfficerToken: string;
  let commissionerToken: string;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;

    // Load org nodes
    corpNode = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'CORP' } });
    zoneAmber = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'ZONE-AMBER' } });
    zoneCrystal = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'ZONE-CRYSTAL' } });
    ward101 = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    ward102 = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-102' } });
    ward201 = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-201' } });

    category = await prisma.category.findFirstOrThrow({ where: { tenantId } });
    subtype = await prisma.subtype.findFirstOrThrow({ where: { tenantId } });

    // Helper to ensure user assignment
    async function ensureAssignment(userId: string, role: Role, orgNodeId: string) {
      const existing = await prisma.userAssignment.findFirst({
        where: { tenantId, userId, role, orgNodeId }
      });
      if (!existing) {
        await prisma.userAssignment.create({
          data: { tenantId, userId, role, orgNodeId }
        });
      }
    }

    // 1. Ward 101 Officer A (seeded)
    const user101A = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000101' } });
    ward101OfficerAId = user101A.id;
    ward101OfficerAToken = generateAccessToken({
      userId: user101A.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    // 2. Ward 101 Officer B (second ward officer in Ward 101 for separation of duties)
    const user101B = await prisma.user.upsert({
      where: { tenantId_phone: { tenantId, phone: '+919000000103' } },
      update: {},
      create: {
        tenantId,
        phone: '+919000000103',
        name: 'Ward Officer Deepa Sharma (Ward 101-B)',
        language: 'mr'
      }
    });
    await ensureAssignment(user101B.id, Role.WARD_OFFICER, ward101.id);
    ward101OfficerBToken = generateAccessToken({
      userId: user101B.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    // 3. Ward 102 Officer (receiving ward in same Amber Zone)
    const user102 = await prisma.user.upsert({
      where: { tenantId_phone: { tenantId, phone: '+919000000104' } },
      update: {},
      create: {
        tenantId,
        phone: '+919000000104',
        name: 'Ward Officer Rajesh Kulkarni (Ward 102)',
        language: 'mr'
      }
    });
    await ensureAssignment(user102.id, Role.WARD_OFFICER, ward102.id);
    ward102OfficerToken = generateAccessToken({
      userId: user102.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    // 4. Ward 201 Officer (in different Crystal Zone)
    const user201 = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000102' } });
    ward201OfficerToken = generateAccessToken({
      userId: user201.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    // 5. Amber Zone Officer
    const amberOfficer = await prisma.user.upsert({
      where: { tenantId_phone: { tenantId, phone: '+919000000011' } },
      update: {},
      create: {
        tenantId,
        phone: '+919000000011',
        name: 'Zone Officer Ananya Deshmukh (Amber Zone)',
        language: 'en'
      }
    });
    await ensureAssignment(amberOfficer.id, Role.ZONE_OFFICER, zoneAmber.id);
    amberZoneOfficerToken = generateAccessToken({
      userId: amberOfficer.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.ZONE_OFFICER]
    });

    // 6. Crystal Zone Officer
    const crystalOfficer = await prisma.user.upsert({
      where: { tenantId_phone: { tenantId, phone: '+919000000012' } },
      update: {},
      create: {
        tenantId,
        phone: '+919000000012',
        name: 'Zone Officer Pradeep Joshi (Crystal Zone)',
        language: 'en'
      }
    });
    await ensureAssignment(crystalOfficer.id, Role.ZONE_OFFICER, zoneCrystal.id);
    crystalZoneOfficerToken = generateAccessToken({
      userId: crystalOfficer.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.ZONE_OFFICER]
    });

    // 7. Commissioner (seeded)
    const commUser = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000002' } });
    commissionerToken = generateAccessToken({
      userId: commUser.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.COMMISSIONER]
    });
  });

  // Helper to create a fresh complaint in a given ward
  async function createTestComplaint(wardId: string, customNumber?: string) {
    const num = customNumber || `CMP-TEST-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    return prisma.complaint.create({
      data: {
        tenantId,
        number: num,
        citizenReference: `CIT-${Date.now()}`,
        citizenPhoneMasked: '+91 ****** 0301',
        citizenPhoneEncrypted: 'enc_9000000301',
        categoryId: category.id,
        subtypeId: subtype.id,
        departmentId: subtype.departmentId,
        wardNodeId: wardId,
        description: 'Test complaint for arbitration and closure approval flows',
        addressText: 'Near Starling Circle, Mayur Vihar',
        latitude: 19.1201,
        longitude: 73.0101,
        currentStatus: 'SUBMITTED'
      }
    });
  }

  // -------------------------------------------------------------------------
  // ENDPOINT 1: POST /complaints/:id/forward/respond & Arbitration
  // -------------------------------------------------------------------------
  describe('Endpoint 1: Forward Response & Nearest Common Ancestor Arbitration', () => {
    it('Ward 101 forwards to Ward 102; actions are blocked while forward is PENDING', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Ward 101 officer forwards to Ward 102
      const forwardRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `fwd-key-${Date.now()}`)
        .send({
          targetWardNodeId: ward102.id,
          reason: 'Jurisdiction belongs to Ward 102'
        });

      expect(forwardRes.status).toBe(200);
      expect(forwardRes.body.success).toBe(true);
      expect(forwardRes.body.forwardCount).toBe(1);
      expect(forwardRes.body.targetWardNodeId).toBe(ward102.id);

      const dbFwd = await prisma.forward.findFirstOrThrow({
        where: { complaintId: complaint.id }
      });
      expect(dbFwd.status).toBe('PENDING');

      // Attempting to forward again while pending must fail
      const duplicateForward = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .set('Idempotency-Key', `fwd-key-dup-${Date.now()}`)
        .send({
          targetWardNodeId: ward101.id,
          reason: 'Another forward attempt while pending'
        });
      expect(duplicateForward.status).toBe(400);
      expect(duplicateForward.body.code).toBe('INVALID_TRANSITION');

      // While forward is PENDING, status-changing ward actions must be blocked
      const assignRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .send({ assigneeId: ward101OfficerAId, notes: 'Assign while pending' });
      expect(assignRes.status).toBe(400);
      expect(assignRes.body.code).toBe('INVALID_TRANSITION');
      expect(assignRes.body.message).toContain('pending forward');

      // Sending ward officer cannot respond to the forward
      const nonReceivingRespond = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `resp-unauth-${Date.now()}`)
        .send({ action: 'ACCEPT' });
      expect(nonReceivingRespond.status).toBe(403);
      expect(nonReceivingRespond.body.code).toBe('FORBIDDEN');
    });

    it('Receiving ward officer ACCEPTS forward: moves ward, updates time in ward, and rejects duplicate responses', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Ward 101 forwards to Ward 102
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `fwd-acc-${Date.now()}`)
        .send({ targetWardNodeId: ward102.id, reason: 'Correct ward is 102' });

      // Receiving Ward 102 officer accepts forward
      const key = `resp-acc-${Date.now()}`;
      const acceptRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .set('Idempotency-Key', key)
        .send({ action: 'ACCEPT' });

      expect(acceptRes.status).toBe(200);
      expect(acceptRes.body.forwardStatus).toBe('ACCEPTED');
      expect(acceptRes.body.currentWardId).toBe(ward102.id);

      // Verify DB state: ward updated, forward accepted, forwardCount incremented
      const updated = await prisma.complaint.findUniqueOrThrow({
        where: { id: complaint.id },
        include: { forwards: true }
      });
      expect(updated.wardNodeId).toBe(ward102.id);
      expect(updated.forwardCount).toBe(1);
      expect(updated.createdAt.getTime()).toBe(complaint.createdAt.getTime());
      expect(updated.forwards[0].updatedAt.getTime()).toBeGreaterThanOrEqual(updated.forwards[0].createdAt.getTime());
      expect(updated.forwards[0].status).toBe('ACCEPTED');

      // Responding twice is rejected
      const respondAgain = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .set('Idempotency-Key', `resp-second-${Date.now()}`)
        .send({ action: 'ACCEPT' });
      expect(respondAgain.status).toBe(400);
      expect(respondAgain.body.code).toBe('INVALID_TRANSITION');
    });

    it('Same-zone reject (Ward 101 to Ward 102): NCA resolves to Amber Zone; ward actions suspended until arbitrated', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Ward 101 forwards to Ward 102
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `fwd-rej-${Date.now()}`)
        .send({ targetWardNodeId: ward102.id, reason: 'Please handle this' });

      // Rejection without reason must fail
      const noReasonRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .set('Idempotency-Key', `rej-noreason-${Date.now()}`)
        .send({ action: 'REJECT_TO_ZONE' });
      expect(noReasonRes.status).toBe(400);
      expect(noReasonRes.body.code).toBe('INVALID_TRANSITION');

      // Ward 102 rejects with mandatory reason
      const rejectRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .set('Idempotency-Key', `rej-success-${Date.now()}`)
        .send({
          action: 'REJECT_TO_ZONE',
          reason: 'Landmark is outside Ward 102 boundary according to GIS survey'
        });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.forwardStatus).toBe('REJECTED');
      expect(rejectRes.body.isUnderArbitration).toBe(true);
      expect(rejectRes.body.arbitrationNodeId).toBe(zoneAmber.id);

      // Verify in DB: complaint isUnderArbitration and arbitrationNodeId set to Amber Zone
      const arbitratedComplaint = await prisma.complaint.findUniqueOrThrow({
        where: { id: complaint.id }
      });
      expect(arbitratedComplaint.isUnderArbitration).toBe(true);
      expect(arbitratedComplaint.arbitrationNodeId).toBe(zoneAmber.id);

      // While under arbitration, ward-level actions are blocked
      const wardAction = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .send({ assigneeId: ward101OfficerAId });
      expect(wardAction.status).toBe(400);
      expect(wardAction.body.code).toBe('INVALID_TRANSITION');
      expect(wardAction.body.message).toContain('arbitration');

      // Officer of different zone (Crystal Zone) cannot arbitrate
      const wrongZoneReForward = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${crystalZoneOfficerToken}`)
        .set('x-assigned-wards', `${ward201.id}`)
        .set('Idempotency-Key', `arb-wrong-zone-${Date.now()}`)
        .send({
          targetWardNodeId: ward101.id,
          reason: 'Crystal zone trying to arbitrate Amber complaint'
        });
      expect(wrongZoneReForward.status).toBe(403);

      // Amber Zone officer re-forwards the complaint (resolving arbitration)
      const amberReForward = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${amberZoneOfficerToken}`)
        .set('x-assigned-wards', `${ward101.id},${ward102.id}`)
        .set('Idempotency-Key', `arb-amber-success-${Date.now()}`)
        .send({
          targetWardNodeId: ward101.id,
          reason: 'Arbitration decision: complaint belongs to Ward 101'
        });

      expect(amberReForward.status).toBe(200);
      expect(amberReForward.body.success).toBe(true);

      // Verify arbitration state cleared in DB
      const postArbitration = await prisma.complaint.findUniqueOrThrow({
        where: { id: complaint.id }
      });
      expect(postArbitration.isUnderArbitration).toBe(false);
      expect(postArbitration.arbitrationNodeId).toBeNull();
    });

    it('Cross-zone reject (Ward 101 to Ward 201): NCA resolves to CORP (Commissioner)', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Ward 101 forwards to Ward 201 (in Crystal Zone)
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `fwd-cross-${Date.now()}`)
        .send({ targetWardNodeId: ward201.id, reason: 'Cross-zone transfer' });

      // Ward 201 officer rejects
      const crossReject = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward201OfficerToken}`)
        .set('x-assigned-wards', ward201.id)
        .set('Idempotency-Key', `cross-rej-${Date.now()}`)
        .send({
          action: 'REJECT_TO_ZONE',
          reason: 'Ward 201 boundary check failed'
        });

      expect(crossReject.status).toBe(200);
      expect(crossReject.body.isUnderArbitration).toBe(true);
      // NCA between /CORP/ZONE-AMBER/WARD-101 and /CORP/ZONE-CRYSTAL/WARD-201 is CORP
      expect(crossReject.body.arbitrationNodeId).toBe(corpNode.id);

      // Amber Zone officer cannot arbitrate a cross-zone conflict (since NCA is CORP)
      const amberCannotArbitrate = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${amberZoneOfficerToken}`)
        .set('x-assigned-wards', `${ward101.id}`)
        .set('Idempotency-Key', `amber-cross-${Date.now()}`)
        .send({ targetWardNodeId: ward101.id, reason: 'Trying to arbitrate' });
      expect(amberCannotArbitrate.status).toBe(403);

      // Commissioner can arbitrate cross-zone
      const commReForward = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${commissionerToken}`)
        .set('Idempotency-Key', `comm-cross-arb-${Date.now()}`)
        .send({ targetWardNodeId: ward101.id, reason: 'Commissioner order: Ward 101 must resolve' });
      expect(commReForward.status).toBe(200);
    });

    it('Arbitration re-forward is allowed even when forward limit has been reached', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Artificially set forwardCount to 3 (the system default limit)
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { forwardCount: 3 }
      });

      // Regular ward officer forward is rejected because limit is reached
      const regularForwardBlocked = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `reg-fwd-limit-${Date.now()}`)
        .send({ targetWardNodeId: ward102.id, reason: 'Exceeding limit' });
      expect(regularForwardBlocked.status).toBe(400);
      expect(regularForwardBlocked.body.code).toBe('FORWARD_LIMIT_REACHED');
      expect(regularForwardBlocked.body.message).toContain('limit');

      // Place complaint under arbitration
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { isUnderArbitration: true, arbitrationNodeId: zoneAmber.id }
      });

      // Amber Zone officer arbitration re-forward succeeds even though forwardCount >= limit
      const arbReForward = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${amberZoneOfficerToken}`)
        .set('x-assigned-wards', `${ward101.id},${ward102.id}`)
        .set('Idempotency-Key', `arb-fwd-limit-${Date.now()}`)
        .send({ targetWardNodeId: ward102.id, reason: 'Zone arbitration override beyond limit' });

      expect(arbReForward.status).toBe(200);
      // forwardCount still increments
      const updated = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(updated.forwardCount).toBe(4);
    });
  });

  // -------------------------------------------------------------------------
  // ENDPOINT 2: POST /complaints/:id/close/approve & Closure Proposals
  // -------------------------------------------------------------------------
  describe('Endpoint 2: Second Approval for Closures & Separation of Duties', () => {
    beforeAll(async () => {
      // Enable closure second approval requirement per closure type: FAKE and NOT_IN_JURISDICTION require it; DUPLICATE does not
      await prisma.configSetting.upsert({
        where: { tenantId_key: { tenantId, key: 'closure_second_approval_required' } },
        update: {
          value: JSON.stringify({
            FAKE: true,
            DUPLICATE: false,
            NOT_IN_JURISDICTION: true
          })
        },
        create: {
          tenantId,
          key: 'closure_second_approval_required',
          value: JSON.stringify({
            FAKE: true,
            DUPLICATE: false,
            NOT_IN_JURISDICTION: true
          }),
          description: 'Require second approval for closure types'
        }
      });
    });

    it('Ward officer closing as FAKE creates a proposal; complaint stays active with pending-closure indicator', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Ward 101 Officer A proposes closure as CLOSED_FAKE
      const proposeRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `prop-fake-${Date.now()}`)
        .send({
          closureType: 'CLOSED_FAKE',
          reason: 'Prank submission from anonymous caller'
        });

      expect(proposeRes.status).toBe(200);
      expect(proposeRes.body.status).toBe('SUBMITTED');
      expect(proposeRes.body.pendingApproval).toBe(true);

      // Verify in DB: complaint is still in original status (SUBMITTED) but has pendingClosureProposalId
      const cDb = await prisma.complaint.findUniqueOrThrow({
        where: { id: complaint.id },
        include: { closureProposals: true }
      });
      expect(cDb.currentStatus).toBe('SUBMITTED');
      expect(cDb.pendingClosureProposalId).toBeDefined();
      expect(cDb.closureProposals.length).toBe(1);
      expect(cDb.closureProposals[0].status).toBe('PENDING');

      // GET complaint includes hasPendingClosure: true and APPROVE_CLOSURE in allowedActions
      // GET complaint as proposer (Officer A): hasPendingClosure is true, but proposer CANNOT approve
      const getResProposer = await request(app)
        .get(`/api/v1/complaints/${complaint.id}`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id);

      expect(getResProposer.status).toBe(200);
      expect(getResProposer.body.hasPendingClosure).toBe(true);
      expect(getResProposer.body.allowedActions).not.toContain('APPROVE_CLOSURE');
      expect(getResProposer.body.allowedActions).not.toContain('ASSIGN');

      // GET complaint as second ward officer (Officer B): CAN approve or reject closure
      const getResApprover = await request(app)
        .get(`/api/v1/complaints/${complaint.id}`)
        .set('Authorization', `Bearer ${ward101OfficerBToken}`)
        .set('x-assigned-wards', ward101.id);

      expect(getResApprover.status).toBe(200);
      expect(getResApprover.body.allowedActions).toContain('APPROVE_CLOSURE');
      expect(getResApprover.body.allowedActions).toContain('REJECT_CLOSURE');

      // While proposal is pending, status-changing mutations are blocked
      const blockAssign = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/assign`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .send({ assigneeId: ward101OfficerAId });
      expect(blockAssign.status).toBe(400);
      expect(blockAssign.body.code).toBe('INVALID_TRANSITION');
      expect(blockAssign.body.message).toContain('pending closure proposal');
    });

    it('Separation of duties: Proposer CANNOT approve own proposal (403 FORBIDDEN)', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Proposer: Ward 101 Officer A
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `prop-self-${Date.now()}`)
        .send({ closureType: 'CLOSED_FAKE', reason: 'Prank submission to test self-approval rejection' });

      // Proposer attempts to approve own closure
      const selfApprove = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close/approve`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `appr-self-${Date.now()}`)
        .send({ action: 'APPROVE' });

      expect(selfApprove.status).toBe(403);
      expect(selfApprove.body.code).toBe('FORBIDDEN');
      expect(selfApprove.body.message).toContain('proposer cannot approve');
    });

    it('Different Ward Officer of same ward APPROVES closure: status transitions to CLOSED_*', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Officer A proposes closure
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `prop-appr-${Date.now()}`)
        .send({ closureType: 'CLOSED_NOT_IN_JURISDICTION', reason: 'Private highway property' });

      // Officer B (different ward officer in same ward) approves
      const approveRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close/approve`)
        .set('Authorization', `Bearer ${ward101OfficerBToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `appr-b-${Date.now()}`)
        .send({ action: 'APPROVE' });

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.proposalStatus).toBe('APPROVED');
      expect(approveRes.body.newStatus).toBe('CLOSED_NOT_IN_JURISDICTION');

      // Verify DB: complaint is CLOSED_NOT_IN_JURISDICTION and pending proposal cleared
      const updated = await prisma.complaint.findUniqueOrThrow({
        where: { id: complaint.id },
        include: { closureProposals: true }
      });
      expect(updated.currentStatus).toBe('CLOSED_NOT_IN_JURISDICTION');
      expect(updated.pendingClosureProposalId).toBeNull();
      expect(updated.closureProposals[0].status).toBe('APPROVED');
    });

    it('Approver REJECTS closure proposal with note: complaint carries on in active status', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Officer A proposes closure
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `prop-rej-${Date.now()}`)
        .send({ closureType: 'CLOSED_FAKE', reason: 'Seems fake' });

      // Rejection without note must fail
      const noNote = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close/approve`)
        .set('Authorization', `Bearer ${ward101OfficerBToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `appr-nonote-${Date.now()}`)
        .send({ action: 'REJECT' });
      expect(noNote.status).toBe(400);

      // Officer B rejects proposal with mandatory note
      const rejectRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close/approve`)
        .set('Authorization', `Bearer ${ward101OfficerBToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `appr-rej-success-${Date.now()}`)
        .send({ action: 'REJECT', note: 'Verified by field visit: garbage dump is real, do not close' });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.proposalStatus).toBe('REJECTED');
      expect(rejectRes.body.currentStatus).toBe('SUBMITTED');

      // Verify DB: complaint remains SUBMITTED, pending proposal cleared
      const updated = await prisma.complaint.findUniqueOrThrow({
        where: { id: complaint.id },
        include: { closureProposals: true }
      });
      expect(updated.currentStatus).toBe('SUBMITTED');
      expect(updated.pendingClosureProposalId).toBeNull();
      expect(updated.closureProposals[0].status).toBe('REJECTED');
      expect(updated.closureProposals[0].decisionNote).toContain('Verified by field visit');
    });

    it('Higher authority (Zone Officer) closes directly without second approval proposal', async () => {
      const complaint = await createTestComplaint(ward101.id);

      const zoneClose = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${amberZoneOfficerToken}`)
        .set('x-assigned-wards', `${ward101.id}`)
        .set('Idempotency-Key', `zone-close-${Date.now()}`)
        .send({ closureType: 'CLOSED_FAKE', reason: 'Direct zone order closure' });

      expect(zoneClose.status).toBe(200);
      expect(zoneClose.body.status).toBe('CLOSED_FAKE');
      expect(zoneClose.body.pendingApproval).toBe(false);

      const updated = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(updated.currentStatus).toBe('CLOSED_FAKE');
    });

    it('Database enforces maximum 1 pending closure proposal per complaint via unique constraint', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Create one pending proposal
      await prisma.closureProposal.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          pendingComplaintId: complaint.id,
          proposedClosure: 'CLOSED_FAKE',
          reason: 'First pending proposal',
          status: 'PENDING',
          proposedById: ward101OfficerAId
        }
      });

      // Attempting to create a second pending proposal with the same pendingComplaintId must violate unique constraint
      await expect(
        prisma.closureProposal.create({
          data: {
            tenantId,
            complaintId: complaint.id,
            pendingComplaintId: complaint.id,
            proposedClosure: 'CLOSED_DUPLICATE',
            reason: 'Second pending proposal attempting race condition',
            status: 'PENDING',
            proposedById: ward101OfficerAId
          }
        })
      ).rejects.toThrow();
    });

    afterAll(async () => {
      // Restore default setting
      await prisma.configSetting.upsert({
        where: { tenantId_key: { tenantId, key: 'closure_second_approval_required' } },
        update: {
          value: JSON.stringify({
            FAKE: false,
            DUPLICATE: false,
            NOT_IN_JURISDICTION: false
          })
        },
        create: {
          tenantId,
          key: 'closure_second_approval_required',
          value: JSON.stringify({
            FAKE: false,
            DUPLICATE: false,
            NOT_IN_JURISDICTION: false
          }),
          description: 'Require second approval for closure types'
        }
      });
    });
  });

  // -------------------------------------------------------------------------
  // ENDPOINT 3: POST /complaints/:id/escalate & Org Hierarchy Resolution
  // -------------------------------------------------------------------------
  describe('Endpoint 3: Manual Escalation & Hierarchy Scope Resolution', () => {
    it('Ward officer manually escalates to ZONE: creates escalation event and timeline event', async () => {
      const complaint = await createTestComplaint(ward101.id);

      const escalateRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/escalate`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `esc-zone-${Date.now()}`)
        .send({
          targetLevel: 'ZONE',
          reason: 'Requires zone-level JCB excavator and specialized crew'
        });

      expect(escalateRes.status).toBe(200);
      expect(escalateRes.body.targetLevel).toBe('ZONE');
      expect(escalateRes.body.targetNodeId).toBe(zoneAmber.id);
      expect(escalateRes.body.targetRole).toBe('ZONE_OFFICER');

      // Verify DB: escalation_events row created, status of complaint NOT changed
      const events = await prisma.escalationEvent.findMany({
        where: { complaintId: complaint.id }
      });
      expect(events.length).toBe(1);
      expect(events[0].targetNodeId).toBe(zoneAmber.id);
      expect(events[0].notes).toContain('JCB excavator');

      const after = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      expect(after.currentStatus).toBe('SUBMITTED'); // Escalation does NOT change status

      // Verify timeline event exists
      const timeline = await prisma.complaintEvent.findMany({
        where: { complaintId: complaint.id, action: 'ESCALATED' }
      });
      expect(timeline.length).toBe(1);
      expect(timeline[0].reason).toContain('JCB excavator');
    });

    it('Escalation ancestry rules: Lateral/downward targets and SUPER_ADMIN are rejected', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Escalation without reason fails
      const noReason = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/escalate`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `esc-noreas-${Date.now()}`)
        .send({ targetLevel: 'ZONE' });
      expect(noReason.status).toBe(400);

      // Targeting SUPER_ADMIN is rejected
      const superAdminTarget = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/escalate`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `esc-sa-${Date.now()}`)
        .send({
          targetRole: 'SUPER_ADMIN',
          reason: 'Trying to escalate to super admin'
        });
      expect(superAdminTarget.status).toBe(400);
      expect(superAdminTarget.body.message).toContain('never an escalation target');

      // Targeting WARD level (lateral / not above caller) is rejected
      const lateralTarget = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/escalate`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `esc-lat-${Date.now()}`)
        .send({
          targetLevel: 'WARD',
          reason: 'Trying to escalate laterally to ward'
        });
      expect(lateralTarget.status).toBe(400);
      expect(lateralTarget.body.message).toMatch(/(No ancestor node matches|strictly above)/);
    });

    it('Scope isolation after escalation: Target zone officer can view; different zone officer CANNOT view (403)', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Escalate to Amber Zone
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/escalate`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `esc-scope-${Date.now()}`)
        .send({
          targetLevel: 'ZONE',
          reason: 'Escalated to Amber Zone management'
        });

      // Amber Zone officer (in scope of Amber Zone wards) CAN view complaint
      const amberView = await request(app)
        .get(`/api/v1/complaints/${complaint.id}`)
        .set('Authorization', `Bearer ${amberZoneOfficerToken}`)
        .set('x-assigned-wards', `${ward101.id},${ward102.id}`);
      expect(amberView.status).toBe(200);
      expect(amberView.body.id).toBe(complaint.id);

      // Crystal Zone officer (different zone) CANNOT view complaint (403 FORBIDDEN_WARD)
      const crystalView = await request(app)
        .get(`/api/v1/complaints/${complaint.id}`)
        .set('Authorization', `Bearer ${crystalZoneOfficerToken}`)
        .set('x-assigned-wards', `${ward201.id}`);
      expect(crystalView.status).toBe(403);
      expect(crystalView.body.code).toBe('FORBIDDEN');
      expect(crystalView.body.message).toContain('FORBIDDEN_WARD');
    });
  });

  // -------------------------------------------------------------------------
  // IDEMPOTENCY VERIFICATION FOR ALL THREE ENDPOINTS
  // -------------------------------------------------------------------------
  describe('Idempotency Replay Verification on All Three Endpoints', () => {
    it('Forward Respond endpoint replays cached response when same Idempotency-Key is reused', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Ward 101 forwards to Ward 102
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `idem-fwd-${Date.now()}`)
        .send({ targetWardNodeId: ward102.id, reason: 'Testing idempotency' });

      const idemKey = `idem-resp-key-${Date.now()}`;

      // First call
      const res1 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .set('Idempotency-Key', idemKey)
        .send({ action: 'ACCEPT' });
      expect(res1.status).toBe(200);
      expect(res1.body.forwardStatus).toBe('ACCEPTED');

      // Duplicate replay with identical key
      const res2 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/forward/respond`)
        .set('Authorization', `Bearer ${ward102OfficerToken}`)
        .set('x-assigned-wards', ward102.id)
        .set('Idempotency-Key', idemKey)
        .send({ action: 'ACCEPT' });
      expect(res2.status).toBe(200);
      expect(res2.body.forwardStatus).toBe('ACCEPTED');
      expect(res2.body.currentWardId).toBe(res1.body.currentWardId);
    });

    it('Closure Approve endpoint replays cached response when same Idempotency-Key is reused', async () => {
      const complaint = await createTestComplaint(ward101.id);

      // Propose closure
      await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', `idem-prop-${Date.now()}`)
        .send({ closureType: 'CLOSED_FAKE', reason: 'Fake complaint test' });

      const idemKey = `idem-appr-key-${Date.now()}`;

      // First approve call
      const res1 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close/approve`)
        .set('Authorization', `Bearer ${ward101OfficerBToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', idemKey)
        .send({ action: 'APPROVE' });
      expect(res1.status).toBe(200);
      expect(res1.body.proposalStatus).toBe('APPROVED');

      // Second replay call
      const res2 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/close/approve`)
        .set('Authorization', `Bearer ${ward101OfficerBToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', idemKey)
        .send({ action: 'APPROVE' });
      expect(res2.status).toBe(200);
      expect(res2.body.proposalStatus).toBe('APPROVED');
    });

    it('Escalate endpoint replays cached response when same Idempotency-Key is reused', async () => {
      const complaint = await createTestComplaint(ward101.id);
      const idemKey = `idem-esc-key-${Date.now()}`;

      // First call
      const res1 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/escalate`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', idemKey)
        .send({ targetLevel: 'ZONE', reason: 'High priority escalation test' });
      expect(res1.status).toBe(200);

      // Replay with identical key
      const res2 = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/escalate`)
        .set('Authorization', `Bearer ${ward101OfficerAToken}`)
        .set('x-assigned-wards', ward101.id)
        .set('Idempotency-Key', idemKey)
        .send({ targetLevel: 'ZONE', reason: 'High priority escalation test' });
      expect(res2.status).toBe(200);
      expect(res2.body.targetNodeId).toBe(res1.body.targetNodeId);

      // Verify that no duplicate escalation events were created in DB
      const events = await prisma.escalationEvent.findMany({
        where: { complaintId: complaint.id }
      });
      expect(events.length).toBe(1);
    });
  });
});
