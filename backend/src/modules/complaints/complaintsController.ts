import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { buildComplaintScopeWhere, assertComplaintInScope } from '../../security/scope.js';
import { hasAnyRole } from '../../security/permissions.js';
import { computeSha256, computePerceptualHash } from '../../utils/hash.js';
import { storageService } from '../../services/storageService.js';
import { getSetting, getHoldReasons, getCannotResolveReasons, getClosureReasons, getReopenReasons } from '../../config/settings.js';
import { ComplaintStatus, Role, Priority, ForwardStatus, ProposalStatus, OrgNode } from '@prisma/client';
import { validateStatusTransition, logRejectedTransition, TransitionError } from '../../services/transitionValidator.js';

export const listComplaintsSchema = z.object({
  wardNodeId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  subtypeId: z.string().uuid().optional(),
  status: z.nativeEnum(ComplaintStatus).optional(),
  slaState: z.enum(['ON_TIME', 'NEAR_BREACH', 'BREACHED', 'ESCALATED']).optional(),
  priority: z.nativeEnum(Priority).optional(),
  assigneeId: z.string().uuid().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(20)
});

export const complaintIdParamSchema = z.object({
  id: z.string().uuid()
});

export const assignSchema = z.object({
  assigneeId: z.string().uuid(),
  notes: z.string().optional()
});

export const checkinSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  accuracy: z.number(),
  mockLocationFlag: z.boolean().default(false),
  deviceIntegrityToken: z.string().optional()
});

export const resolveSchema = z.object({
  beforeAttachmentId: z.string().uuid(),
  afterAttachmentId: z.string().uuid(),
  resolutionNote: z.string().optional()
});

export const cannotResolveSchema = z.object({
  reason: z.string().min(3).optional(),
  reasonCode: z.string().min(3).optional(),
  attachmentId: z.string().uuid().optional(),
  note: z.string().optional()
}).refine((data) => Boolean(data.reason || data.reasonCode), {
  message: "Either 'reasonCode' or deprecated 'reason' is required"
});

export const reviewSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  rejectionReason: z.string().optional()
});

export const forwardSchema = z.object({
  targetWardNodeId: z.string().uuid(),
  reason: z.string().min(3)
});

export const forwardRespondSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT_TO_ZONE']),
  reason: z.string().optional()
});

export const holdSchema = z.object({
  reason: z.string().min(3).optional(),
  reasonCode: z.string().min(3).optional(),
  note: z.string().optional(),
  expectedResumeDate: z.string().datetime().optional()
}).refine((data) => Boolean(data.reason || data.reasonCode), {
  message: "Either 'reasonCode' or deprecated 'reason' is required"
});

export const closeSchema = z.object({
  closureType: z.enum(['CLOSED_FAKE', 'CLOSED_DUPLICATE', 'CLOSED_NOT_IN_JURISDICTION']),
  reason: z.string().min(3).optional(),
  reasonCode: z.string().min(3).optional(),
  note: z.string().optional(),
  duplicateOfComplaintId: z.string().uuid().optional()
}).refine((data) => Boolean(data.reason || data.reasonCode), {
  message: "Either 'reasonCode' or deprecated 'reason' is required"
});

export const closeApproveSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']).optional(),
  action: z.enum(['APPROVE', 'REJECT']).optional(),
  note: z.string().optional(),
  reason: z.string().optional()
}).refine((data) => Boolean(data.decision || data.action), {
  message: 'Either decision or action must be APPROVE or REJECT'
});

export const reopenSchema = z.object({
  reason: z.string().min(3).optional(),
  reasonCode: z.string().min(3).optional(),
  note: z.string().optional()
}).refine((data) => Boolean(data.reason || data.reasonCode), {
  message: "Either 'reasonCode' or deprecated 'reason' is required"
});

export const escalateSchema = z.object({
  targetLevel: z.string().optional(),
  targetNodeId: z.string().uuid().optional(),
  targetRole: z.nativeEnum(Role).optional(),
  reason: z.string().min(3)
}).refine((data) => data.targetLevel || data.targetNodeId || data.targetRole, {
  message: 'At least one of targetLevel, targetNodeId, or targetRole must be specified'
});

export const revealCitizenPhoneSchema = z.object({
  reason: z.string().min(5, 'Reason is mandatory and must be at least 5 characters')
});

/**
 * Finds the nearest common ancestor (NCA) of two wards in the org tree.
 * Compares discrete path segments element by element (never string prefix).
 */
export async function findNearestCommonAncestor(
  prismaClient: typeof prisma,
  tenantId: string,
  wardAId: string,
  wardBId: string
): Promise<OrgNode> {
  const [nodeA, nodeB] = await Promise.all([
    prismaClient.orgNode.findUnique({ where: { id: wardAId } }),
    prismaClient.orgNode.findUnique({ where: { id: wardBId } })
  ]);

  if (!nodeA || !nodeB) {
    throw new Error('Org nodes for common ancestor comparison not found');
  }

  const segA = nodeA.path.split('/').filter(Boolean);
  const segB = nodeB.path.split('/').filter(Boolean);

  const commonSegments: string[] = [];
  const minLen = Math.min(segA.length, segB.length);
  for (let i = 0; i < minLen; i++) {
    if (segA[i] === segB[i]) {
      commonSegments.push(segA[i]);
    } else {
      break;
    }
  }

  if (commonSegments.length === 0) {
    throw new Error('No common ancestor path between the two org nodes');
  }

  const commonPath = '/' + commonSegments.join('/');
  const ancestorNode = await prismaClient.orgNode.findFirst({
    where: {
      tenantId,
      path: commonPath
    }
  });

  if (!ancestorNode) {
    throw new Error(`Ancestor org node with path ${commonPath} not found`);
  }

  return ancestorNode;
}

/**
 * Checks whether the given user is authorized to arbitrate a complaint.
 * Anyone whose assignment node is the arbitration node or an ancestor of it may arbitrate.
 */
export async function canUserArbitrate(
  prismaClient: typeof prisma,
  tenantId: string,
  userId: string,
  roles: Role[],
  arbitrationNodeId: string
): Promise<boolean> {
  if (roles.includes(Role.SUPER_ADMIN) || roles.includes(Role.COMMISSIONER)) {
    return true;
  }

  const arbitrationNode = await prismaClient.orgNode.findUnique({ where: { id: arbitrationNodeId } });
  if (!arbitrationNode) return false;

  const userAssignments = await prismaClient.userAssignment.findMany({
    where: { tenantId, userId, active: true },
    include: { orgNode: true }
  });

  const arbSegments = arbitrationNode.path.split('/').filter(Boolean);

  for (const assignment of userAssignments) {
    const userSegments = assignment.orgNode.path.split('/').filter(Boolean);
    if (userSegments.length <= arbSegments.length) {
      const isAncestorOrSelf = userSegments.every((seg, idx) => seg === arbSegments[idx]);
      if (isAncestorOrSelf) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Resolves an escalation target to an ancestor org node of the complaint ward
 * that is strictly above the caller's own assignment node.
 */
export async function resolveEscalationTarget(
  prismaClient: typeof prisma,
  tenantId: string,
  wardNodeId: string,
  callerUserId: string,
  callerRoles: Role[],
  target: { targetLevel?: string; targetNodeId?: string; targetRole?: Role }
): Promise<{ targetNode: OrgNode; escalatedToRole: Role }> {
  if (target.targetRole === Role.SUPER_ADMIN) {
    throw new TransitionError('SUPER_ADMIN is never an escalation target', 'INVALID_TRANSITION', 400);
  }

  const wardNode = await prismaClient.orgNode.findUnique({ where: { id: wardNodeId } });
  if (!wardNode) {
    throw new TransitionError('Complaint ward not found', 'INVALID_TRANSITION', 400);
  }

  const wardSegments = wardNode.path.split('/').filter(Boolean);
  const ancestorPaths: string[] = [];
  for (let i = 1; i < wardSegments.length; i++) {
    ancestorPaths.push('/' + wardSegments.slice(0, i).join('/'));
  }

  const ancestorNodes = await prismaClient.orgNode.findMany({
    where: {
      tenantId,
      path: { in: ancestorPaths }
    }
  });

  let targetNode: OrgNode | undefined;

  if (target.targetNodeId) {
    targetNode = ancestorNodes.find((n) => n.id === target.targetNodeId);
    if (!targetNode) {
      throw new TransitionError('Target node is not an ancestor of the complaint ward', 'INVALID_TRANSITION', 400);
    }
  } else if (target.targetLevel) {
    const levelUpper = target.targetLevel.toUpperCase();
    targetNode = ancestorNodes.find((n) => n.type.toUpperCase() === levelUpper || n.code.toUpperCase() === levelUpper);
    if (!targetNode) {
      throw new TransitionError(`No ancestor node matches target level '${target.targetLevel}'`, 'INVALID_TRANSITION', 400);
    }
  } else if (target.targetRole) {
    if (target.targetRole === Role.ZONE_OFFICER) {
      targetNode = ancestorNodes.find((n) => n.type === 'ZONE');
    } else if (target.targetRole === Role.COMMISSIONER) {
      targetNode = ancestorNodes.find((n) => n.type === 'CORPORATION');
    }
    if (!targetNode) {
      throw new TransitionError(`No ancestor node matches target role '${target.targetRole}'`, 'INVALID_TRANSITION', 400);
    }
  }

  if (!targetNode) {
    throw new TransitionError('Could not resolve escalation target node', 'INVALID_TRANSITION', 400);
  }

  const callerAssignments = await prismaClient.userAssignment.findMany({
    where: { tenantId, userId: callerUserId, active: true },
    include: { orgNode: true }
  });

  const targetSegments = targetNode.path.split('/').filter(Boolean);

  if (callerRoles.includes(Role.COMMISSIONER) && targetSegments.length >= 1) {
    throw new TransitionError('Cannot escalate beyond corporation level', 'INVALID_TRANSITION', 400);
  }

  let hasValidLowerAssignment = false;
  for (const asgn of callerAssignments) {
    const asgnSegments = asgn.orgNode.path.split('/').filter(Boolean);
    if (targetSegments.length < asgnSegments.length) {
      const isStrictPrefix = targetSegments.every((seg, idx) => seg === asgnSegments[idx]);
      if (isStrictPrefix) {
        hasValidLowerAssignment = true;
        break;
      }
    }
  }

  if (!hasValidLowerAssignment && callerAssignments.length === 0) {
    if (targetSegments.length < wardSegments.length) {
      hasValidLowerAssignment = true;
    }
  }

  if (!hasValidLowerAssignment) {
    throw new TransitionError('Escalation target must be strictly above caller in org tree', 'INVALID_TRANSITION', 400);
  }

  let escalatedToRole: Role = Role.COMMISSIONER;
  if (targetNode.type === 'ZONE') {
    escalatedToRole = Role.ZONE_OFFICER;
  } else if (targetNode.type === 'CORPORATION') {
    escalatedToRole = Role.COMMISSIONER;
  } else if (targetNode.type === 'WARD') {
    escalatedToRole = Role.WARD_OFFICER;
  }

  return { targetNode, escalatedToRole };
}

/**
 * Checks whether an action is blocked due to a pending forward, ongoing arbitration,
 * or a pending closure proposal.
 */
async function checkActionBlocked(
  complaint: { id: string; isUnderArbitration?: boolean; pendingClosureProposalId?: string | null },
  req: Request,
  res: Response,
  allowedDuringPendingProposal = false
): Promise<boolean> {
  const pendingForward = await prisma.forward.findFirst({
    where: { complaintId: complaint.id, status: ForwardStatus.PENDING }
  });
  if (pendingForward) {
    res.status(400).json({
      code: 'INVALID_TRANSITION',
      message: 'Action blocked: Complaint has a pending forward awaiting response',
      requestId: req.id
    });
    return true;
  }

  if (complaint.isUnderArbitration) {
    res.status(400).json({
      code: 'INVALID_TRANSITION',
      message: 'Action blocked: Complaint is under arbitration and can only be re-forwarded by the arbitrating officer',
      requestId: req.id
    });
    return true;
  }

  if (complaint.pendingClosureProposalId && !allowedDuringPendingProposal) {
    res.status(400).json({
      code: 'INVALID_TRANSITION',
      message: 'Action blocked: Complaint has a pending closure proposal awaiting second approval',
      requestId: req.id
    });
    return true;
  }

  return false;
}

export function computeAllowedActions(
  complaint: {
    currentStatus: ComplaintStatus;
    wardNodeId: string;
    currentOwnerId?: string | null;
    isUnderArbitration?: boolean;
    pendingClosureProposalId?: string | null;
    forwards?: Array<{ id: string; status: ForwardStatus; toWardId: string; fromWardId: string }>;
    events?: Array<{ actorId?: string | null; action?: string }>;
    closureProposals?: Array<{ id: string; status: ProposalStatus; proposedById: string }>;
  },
  user: { userId: string; roles: string[] },
  userScope: { isCityWide: boolean; allowedWardNodeIds: string[] }
): string[] {
  const actions: string[] = [];
  const roles = user.roles || [];

  // Auditor is strictly read-only
  if (roles.includes(Role.AUDITOR) && roles.length === 1) {
    return [];
  }

  // 1. Pending forward check
  const pendingForward = complaint.forwards?.find((f) => f.status === ForwardStatus.PENDING);
  if (pendingForward) {
    const isReceivingWard = userScope.isCityWide || userScope.allowedWardNodeIds.includes(pendingForward.toWardId);
    if (isReceivingWard && roles.some((r) => ([Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN] as string[]).includes(r))) {
      return ['FORWARD_RESPOND'];
    }
    return [];
  }

  // 2. Under arbitration check
  if (complaint.isUnderArbitration) {
    const canArbitrateRole = roles.some((r) => ([Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN] as string[]).includes(r));
    if (canArbitrateRole) {
      return ['FORWARD'];
    }
    return [];
  }

  // 3. Pending closure proposal check
  const hasPendingProposal = Boolean(complaint.pendingClosureProposalId);
  if (hasPendingProposal) {
    const isManager = roles.some((r) => ([Role.SUPER_ADMIN, Role.COMMISSIONER, Role.ZONE_OFFICER, Role.WARD_OFFICER] as string[]).includes(r))
      && (userScope.isCityWide || userScope.allowedWardNodeIds.includes(complaint.wardNodeId));

    if (isManager) {
      actions.push('REVEAL_PHONE', 'ESCALATE');
      const activeProposal = complaint.closureProposals?.find((p) => p.status === ProposalStatus.PENDING);
      if (!activeProposal || activeProposal.proposedById !== user.userId) {
        actions.push('APPROVE_CLOSURE', 'REJECT_CLOSURE');
      }
    }
    return Array.from(new Set(actions));
  }

  const isFieldOfficer = roles.includes(Role.FIELD_OFFICER);
  const isAssignedToUser = complaint.currentOwnerId === user.userId;

  if (isFieldOfficer && isAssignedToUser) {
    if (complaint.currentStatus === ComplaintStatus.ASSIGNED) {
      actions.push('ACCEPT', 'CHECKIN', 'CANNOT_RESOLVE');
    } else if (complaint.currentStatus === ComplaintStatus.IN_PROGRESS) {
      actions.push('RESOLVE', 'CANNOT_RESOLVE');
    }
  }

  const managerRoles: string[] = [Role.SUPER_ADMIN, Role.COMMISSIONER, Role.ZONE_OFFICER, Role.WARD_OFFICER];
  const isManager = roles.some((r) => managerRoles.includes(r))
    && (userScope.isCityWide || userScope.allowedWardNodeIds.includes(complaint.wardNodeId));

  if (isManager) {
    actions.push('REVEAL_PHONE');

    if (complaint.currentStatus === ComplaintStatus.SUBMITTED) {
      actions.push('SEEN', 'ASSIGN', 'FORWARD', 'HOLD', 'CLOSE', 'ESCALATE');
    } else if (complaint.currentStatus === ComplaintStatus.SEEN || complaint.currentStatus === ComplaintStatus.REOPENED) {
      actions.push('ASSIGN', 'FORWARD', 'HOLD', 'CLOSE', 'ESCALATE');
    } else if (complaint.currentStatus === ComplaintStatus.ASSIGNED || complaint.currentStatus === ComplaintStatus.IN_PROGRESS) {
      actions.push('ASSIGN', 'FORWARD', 'HOLD', 'CLOSE', 'ESCALATE');
    } else if (complaint.currentStatus === ComplaintStatus.ON_HOLD) {
      actions.push('RESUME', 'CLOSE', 'FORWARD', 'ESCALATE');
    } else if (complaint.currentStatus === ComplaintStatus.RESOLVED_PENDING_APPROVAL) {
      const resolverId = complaint.events?.[0]?.actorId || complaint.currentOwnerId;
      if (resolverId !== user.userId) {
        actions.push('REVIEW');
      }
      actions.push('REOPEN');
    } else if (
      ([ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED_FAKE, ComplaintStatus.CLOSED_DUPLICATE, ComplaintStatus.CLOSED_NOT_IN_JURISDICTION] as string[]).includes(complaint.currentStatus)
    ) {
      actions.push('REOPEN');
    }
  }

  return Array.from(new Set(actions));
}

export async function listComplaints(req: Request, res: Response, next: NextFunction) {
  try {
    const scopeWhere = buildComplaintScopeWhere(req.userScope!);
    const query = req.query as any;

    const where: any = {
      ...scopeWhere
    };

    if (query.wardNodeId) where.wardNodeId = query.wardNodeId;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.subtypeId) where.subtypeId = query.subtypeId;
    if (query.status) where.currentStatus = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.assigneeId) where.currentOwnerId = query.assigneeId;

    if (query.search) {
      where.OR = [
        { number: { contains: query.search } },
        { citizenReference: { contains: query.search } },
        { addressText: { contains: query.search } },
        { description: { contains: query.search } }
      ];
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      prisma.complaint.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          subtype: true,
          category: true,
          department: true,
          wardNode: true,
          currentOwner: true,
          forwards: true,
          closureProposals: true
        }
      }),
      prisma.complaint.count({ where })
    ]);

    const formatted = items.map((c) => ({
      id: c.id,
      tenantId: c.tenantId,
      number: c.number,
      citizenReference: c.citizenReference,
      citizenPhoneMasked: c.citizenPhoneMasked,
      subtypeCode: c.subtype.code,
      subtypeNameEn: c.subtype.nameEn,
      subtypeNameMr: c.subtype.nameMr,
      categoryCode: c.category.code,
      departmentCode: c.department.code,
      wardNodeId: c.wardNodeId,
      wardName: c.wardNode.name,
      addressText: c.addressText,
      landmark: c.landmark,
      latitude: c.latitude,
      longitude: c.longitude,
      currentStatus: c.currentStatus,
      currentOwnerId: c.currentOwnerId,
      currentOwnerName: c.currentOwner?.name || null,
      priority: c.priority,
      slaState: 'ON_TIME',
      slaDueAt: null,
      slaRemainingSeconds: null,
      totalAgeSeconds: Math.floor((Date.now() - c.originalCreatedAt.getTime()) / 1000),
      timeSpentCurrentWardSeconds: Math.floor((Date.now() - c.updatedAt.getTime()) / 1000),
      forwardCount: c.forwardCount,
      isUnderArbitration: c.isUnderArbitration,
      arbitrationNodeId: c.arbitrationNodeId,
      hasPendingClosure: Boolean(c.pendingClosureProposalId),
      pendingForwardSummary: (() => {
        const pf = c.forwards?.find((f) => f.status === ForwardStatus.PENDING);
        return pf ? { id: pf.id, fromWardId: pf.fromWardId, toWardId: pf.toWardId, status: pf.status } : null;
      })(),
      allowedActions: computeAllowedActions(c, req.user!, req.userScope!),
      originalCreatedAt: c.originalCreatedAt.toISOString(),
      updatedAt: c.updatedAt.toISOString()
    }));

    return res.status(200).json({
      items: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    });
  } catch (error) {
    next(error);
  }
}

export async function getComplaintById(req: Request, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id },
      include: {
        subtype: true,
        category: true,
        department: true,
        wardNode: true,
        currentOwner: true,
        attachments: true,
        forwards: {
          include: {
            fromWard: true,
            toWard: true,
            forwardedBy: true
          }
        },
        holds: {
          include: {
            holdBy: true,
            resumedBy: true
          }
        },
        closureProposals: true
      }
    });

    if (!complaint) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Complaint not found',
        requestId: req.id
      });
    }

    // Enforce central scope
    assertComplaintInScope(complaint, req.userScope!);

    return res.status(200).json({
      id: complaint.id,
      tenantId: complaint.tenantId,
      number: complaint.number,
      citizenReference: complaint.citizenReference,
      citizenPhoneMasked: complaint.citizenPhoneMasked,
      citizenPhoneRevealed: req.userScope?.isCityWide ? '+919000000301' : null,
      description: complaint.description,
      source: complaint.source,
      subtypeCode: complaint.subtype.code,
      subtypeNameEn: complaint.subtype.nameEn,
      subtypeNameMr: complaint.subtype.nameMr,
      categoryCode: complaint.category.code,
      departmentCode: complaint.department.code,
      wardNodeId: complaint.wardNodeId,
      wardName: complaint.wardNode.name,
      addressText: complaint.addressText,
      landmark: complaint.landmark,
      latitude: complaint.latitude,
      longitude: complaint.longitude,
      accuracy: complaint.accuracy,
      currentStatus: complaint.currentStatus,
      currentOwnerId: complaint.currentOwnerId,
      currentOwnerName: complaint.currentOwner?.name || null,
      priority: complaint.priority,
      slaState: 'ON_TIME',
      slaDueAt: null,
      slaRemainingSeconds: null,
      totalAgeSeconds: Math.floor((Date.now() - complaint.originalCreatedAt.getTime()) / 1000),
      timeSpentCurrentWardSeconds: Math.floor((Date.now() - complaint.updatedAt.getTime()) / 1000),
      forwardCount: complaint.forwardCount,
      isUnderArbitration: complaint.isUnderArbitration,
      arbitrationNodeId: complaint.arbitrationNodeId,
      hasPendingClosure: Boolean(complaint.pendingClosureProposalId),
      pendingForwardSummary: (() => {
        const pf = complaint.forwards.find((f) => f.status === ForwardStatus.PENDING);
        return pf ? { id: pf.id, fromWardId: pf.fromWardId, toWardId: pf.toWardId, status: pf.status } : null;
      })(),
      allowedActions: computeAllowedActions(complaint, req.user!, req.userScope!),
      originalCreatedAt: complaint.originalCreatedAt.toISOString(),
      updatedAt: complaint.updatedAt.toISOString(),
      attachments: complaint.attachments.map((a) => ({
        id: a.id,
        kind: a.kind,
        signedUrl: storageService.generateSignedUrl(a.storageKey),
        sha256: a.sha256,
        perceptualHash: a.perceptualHash,
        latitude: a.latitude,
        longitude: a.longitude,
        accuracy: a.accuracy,
        mockLocationFlag: a.mockLocationFlag,
        deviceId: a.deviceId,
        capturedAtDevice: a.capturedAtDevice.toISOString(),
        receivedAtServer: a.receivedAtServer.toISOString()
      })),
      forwards: complaint.forwards.map((f) => ({
        id: f.id,
        fromWardId: f.fromWardId,
        fromWardName: f.fromWard.name,
        toWardId: f.toWardId,
        toWardName: f.toWard.name,
        forwardedByName: f.forwardedBy.name,
        reason: f.reason,
        status: f.status,
        outcomeNotes: f.outcomeNotes,
        createdAt: f.createdAt.toISOString()
      })),
      holds: complaint.holds.map((h) => ({
        id: h.id,
        holdByName: h.holdBy.name,
        reason: h.reason,
        expectedResumeDate: h.expectedResumeDate?.toISOString() || null,
        resumedByName: h.resumedBy?.name || null,
        resumedAt: h.resumedAt?.toISOString() || null,
        createdAt: h.createdAt.toISOString()
      }))
    });
  } catch (error) {
    next(error);
  }
}

export async function getTimeline(req: Request, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id }
    });

    if (!complaint) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Complaint not found',
        requestId: req.id
      });
    }

    assertComplaintInScope(complaint, req.userScope!);

    const events = await prisma.complaintEvent.findMany({
      where: { complaintId: complaint.id },
      orderBy: { createdAt: 'asc' }
    });

    return res.status(200).json(
      events.map((e) => ({
        id: e.id,
        complaintId: e.complaintId,
        actorId: e.actorId,
        actorName: e.actorName,
        role: e.role,
        action: e.action,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        reason: e.reason,
        metadata: e.metadata ? JSON.parse(e.metadata) : null,
        whatsappDeliveryStatus: e.whatsappDeliveryStatus,
        createdAt: e.createdAt.toISOString()
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function getEvidence(req: Request, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id },
      include: { attachments: true }
    });

    if (!complaint) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Complaint not found',
        requestId: req.id
      });
    }

    assertComplaintInScope(complaint, req.userScope!);

    // Query distances between evidence photos and complaint site using PostGIS ST_Distance
    const attachmentsWithDistance = await prisma.$queryRaw<Array<{
      id: string;
      distanceMeters: number | null;
    }>>`
      SELECT 
        a.id,
        CASE 
          WHEN a.location IS NOT NULL AND c.location IS NOT NULL 
          THEN ROUND(ST_Distance(c.location, a.location)::numeric, 1)
          ELSE NULL 
        END AS "distanceMeters"
      FROM complaint_attachments a
      JOIN complaints c ON c.id = a."complaintId"
      WHERE a."complaintId" = ${complaint.id}
    `;

    const distanceMap = new Map(attachmentsWithDistance.map((d) => [d.id, d.distanceMeters]));

    return res.status(200).json(
      complaint.attachments.map((a) => ({
        id: a.id,
        kind: a.kind,
        signedUrl: storageService.generateSignedUrl(a.storageKey),
        sha256: a.sha256,
        perceptualHash: a.perceptualHash,
        latitude: a.latitude,
        longitude: a.longitude,
        accuracy: a.accuracy,
        mockLocationFlag: a.mockLocationFlag,
        deviceId: a.deviceId,
        distanceMeters: distanceMap.get(a.id) != null ? Number(distanceMap.get(a.id)) : null,
        capturedAtDevice: a.capturedAtDevice.toISOString(),
        receivedAtServer: a.receivedAtServer.toISOString()
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function markSeen(req: Request, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition: SUBMITTED -> SEEN
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'MARK_SEEN',
      targetStatus: ComplaintStatus.SEEN,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      }
    });

    // Conditional update: ensure status is still the one validated
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: complaint.currentStatus
      },
      data: { currentStatus: ComplaintStatus.SEEN }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: complaint.currentStatus,
        toStatus: ComplaintStatus.SEEN,
        action: 'MARK_SEEN',
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Ward Officer',
        role: req.userScope!.roles[0],
        action: 'MARK_SEEN',
        fromStatus: complaint.currentStatus,
        toStatus: ComplaintStatus.SEEN
      }
    });

    return res.status(200).json({ success: true, status: ComplaintStatus.SEEN });
  } catch (error) {
    next(error);
  }
}

export async function assignComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const { assigneeId, notes } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'ASSIGN',
      targetStatus: ComplaintStatus.ASSIGNED,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      }
    });

    // Verify assignee is in same ward
    const assigneeAssignment = await prisma.userAssignment.findFirst({
      where: {
        userId: assigneeId,
        orgNodeId: complaint.wardNodeId,
        role: Role.FIELD_OFFICER
      }
    });

    if (!assigneeAssignment) {
      return res.status(400).json({
        code: 'INVALID_ASSIGNEE',
        message: 'Assignee must be a registered field officer of the complaint ward',
        requestId: req.id
      });
    }

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        currentOwnerId: assigneeId,
        currentStatus: ComplaintStatus.ASSIGNED
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.ASSIGNED,
        action: 'ASSIGN',
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.assignment.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        assignedById: req.user!.userId,
        assignedToId: assigneeId,
        wardNodeId: complaint.wardNodeId,
        notes
      }
    });

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Ward Officer',
        role: Role.WARD_OFFICER,
        action: 'ASSIGNED',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.ASSIGNED,
        reason: notes
      }
    });

    return res.status(200).json({ success: true, status: ComplaintStatus.ASSIGNED, assignedToId: assigneeId });
  } catch (error) {
    next(error);
  }
}

export async function selfAcceptComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'SELF_ACCEPT',
      targetStatus: ComplaintStatus.ASSIGNED,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      }
    });

    const selfAcceptEnabled = await getSetting(prisma, complaint.tenantId, 'enable_self_accept');
    if (!selfAcceptEnabled) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Self-acceptance of complaints is disabled by configuration',
        requestId: req.id
      });
    }

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        currentOwnerId: req.user!.userId,
        currentStatus: ComplaintStatus.ASSIGNED
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.ASSIGNED,
        action: 'SELF_ACCEPT',
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Field Officer',
        role: Role.FIELD_OFFICER,
        action: 'SELF_ACCEPTED',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.ASSIGNED
      }
    });

    return res.status(200).json({ success: true, status: ComplaintStatus.ASSIGNED });
  } catch (error) {
    next(error);
  }
}

export async function checkin(req: Request, res: Response, next: NextFunction) {
  try {
    const { latitude, longitude, accuracy, mockLocationFlag, deviceIntegrityToken: _deviceIntegrityToken } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'CHECKIN',
      targetStatus: ComplaintStatus.IN_PROGRESS,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      }
    });

    // Calculate geofence distance using PostGIS ST_Distance on geography (longitude first, then latitude)
    const [geoResult] = await prisma.$queryRaw<Array<{ distance_meters: number }>>`
      SELECT ST_Distance(
        c.location,
        ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
      ) AS distance_meters
      FROM complaints c
      WHERE c.id = ${complaint.id}
    `;
    const distanceMeters = geoResult ? Math.round(geoResult.distance_meters) : 0;
    const geofenceRadius = await getSetting(prisma, complaint.tenantId, 'geofence_radius_meters');

    if (distanceMeters > geofenceRadius) {
      return res.status(400).json({
        code: 'GEOFENCE_BREACH',
        message: `Check-in location is ${distanceMeters}m away from site. Maximum allowed is ${geofenceRadius}m.`,
        requestId: req.id,
        details: { distanceMeters, allowedRadius: geofenceRadius }
      });
    }

    if (mockLocationFlag) {
      const mockAction = await getSetting(prisma, complaint.tenantId, 'mock_location_action');
      if (mockAction === 'REJECT') {
        return res.status(400).json({
          code: 'MOCK_LOCATION_REJECTED',
          message: 'Mock locations are not permitted',
          requestId: req.id
        });
      }

      // Flag integrity
      await prisma.integrityFlag.create({
        data: {
          tenantId: complaint.tenantId,
          type: 'MOCK_LOCATION',
          severity: Priority.HIGH,
          subjectUserId: req.user!.userId,
          complaintId: complaint.id,
          evidenceRefs: JSON.stringify({ latitude, longitude, accuracy, mockLocationFlag }),
          status: 'OPEN'
        }
      });
    }

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: { currentStatus: ComplaintStatus.IN_PROGRESS }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.IN_PROGRESS,
        action: 'CHECKIN',
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Field Officer',
        role: Role.FIELD_OFFICER,
        action: 'ON_SITE_CHECKIN',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.IN_PROGRESS,
        latitude,
        longitude
      }
    });

    return res.status(200).json({
      success: true,
      status: ComplaintStatus.IN_PROGRESS,
      distanceMeters
    });
  } catch (error) {
    next(error);
  }
}

export async function resolveComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const { beforeAttachmentId, afterAttachmentId, resolutionNote } = req.body;
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id },
      include: { attachments: true, events: true }
    });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'RESOLVE',
      targetStatus: ComplaintStatus.RESOLVED_PENDING_APPROVAL,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      }
    });

    // Verify before and after evidence exist
    const hasBefore = complaint.attachments.some((a) => a.id === beforeAttachmentId && a.kind === 'BEFORE_PHOTO');
    const hasAfter = complaint.attachments.some((a) => a.id === afterAttachmentId && a.kind === 'AFTER_PHOTO');

    if (!hasBefore || !hasAfter) {
      return res.status(400).json({
        code: 'MISSING_EVIDENCE',
        message: 'Both BEFORE_PHOTO and AFTER_PHOTO attachments are mandatory to resolve a complaint',
        requestId: req.id
      });
    }

    // Resolve geofence check using PostGIS on geography
    const afterAttachment = complaint.attachments.find((a) => a.id === afterAttachmentId);
    if (afterAttachment?.latitude != null && afterAttachment?.longitude != null) {
      const [resGeo] = await prisma.$queryRaw<Array<{ distance_meters: number }>>`
        SELECT ST_Distance(
          c.location,
          a.location
        ) AS distance_meters
        FROM complaints c, complaint_attachments a
        WHERE c.id = ${complaint.id} AND a.id = ${afterAttachmentId}
      `;
      const resolveDistanceMeters = resGeo ? Math.round(resGeo.distance_meters) : 0;
      const geofenceRadius = await getSetting(prisma, complaint.tenantId, 'geofence_radius_meters');
      if (resolveDistanceMeters > geofenceRadius) {
        return res.status(400).json({
          code: 'GEOFENCE_BREACH',
          message: `Resolution photo location is ${resolveDistanceMeters}m away from site. Maximum allowed is ${geofenceRadius}m.`,
          requestId: req.id,
          details: { distanceMeters: resolveDistanceMeters, allowedRadius: geofenceRadius }
        });
      }
    }

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: { currentStatus: ComplaintStatus.RESOLVED_PENDING_APPROVAL }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.RESOLVED_PENDING_APPROVAL,
        action: 'RESOLVE',
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Field Officer',
        role: Role.FIELD_OFFICER,
        action: 'SUBMIT_RESOLUTION',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.RESOLVED_PENDING_APPROVAL,
        reason: resolutionNote
      }
    });

    return res.status(200).json({
      success: true,
      status: ComplaintStatus.RESOLVED_PENDING_APPROVAL
    });
  } catch (error) {
    next(error);
  }
}

export async function cannotResolve(req: Request, res: Response, next: NextFunction) {
  try {
    const reason = (req.body.reasonCode || req.body.reason) as string;
    const note = req.body.note as string | undefined;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'CANNOT_RESOLVE',
      targetStatus: ComplaintStatus.SUBMITTED,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      },
      reason
    });

    // Validate reason code against configured list
    const allowedCannotResolveReasons = await getCannotResolveReasons(prisma, complaint.tenantId);
    if (!allowedCannotResolveReasons.includes(reason)) {
      return res.status(400).json({
        code: 'INVALID_REASON_CODE',
        message: `Invalid cannot-resolve reason code '${reason}'. Allowed codes: ${allowedCannotResolveReasons.join(', ')}`,
        requestId: req.id
      });
    }

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        currentStatus: ComplaintStatus.SUBMITTED,
        currentOwnerId: null
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.SUBMITTED,
        action: 'CANNOT_RESOLVE',
        reason,
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Field Officer',
        role: Role.FIELD_OFFICER,
        action: 'CANNOT_RESOLVE',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.SUBMITTED,
        reason: `${reason}: ${note || ''}`
      }
    });

    return res.status(200).json({ success: true, status: ComplaintStatus.SUBMITTED });
  } catch (error) {
    next(error);
  }
}

export async function reviewResolution(req: Request, res: Response, next: NextFunction) {
  try {
    const { action, rejectionReason } = req.body;
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id },
      include: {
        events: {
          where: { action: 'SUBMIT_RESOLUTION' },
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      }
    });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    const resolverId = complaint.events[0]?.actorId || complaint.currentOwnerId;
    const transitionAction = action === 'APPROVE' ? 'REVIEW_APPROVE' : 'REVIEW_REJECT';
    const nextStatus = action === 'APPROVE' ? ComplaintStatus.RESOLVED : ComplaintStatus.REOPENED;

    // Validate transition (handles role check & separation of duties)
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint: {
        ...complaint,
        resolverId
      },
      action: transitionAction,
      targetStatus: nextStatus,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      },
      reason: rejectionReason,
      extraContext: { resolverId }
    });

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        currentStatus: nextStatus,
        ...(action === 'REJECT' ? { currentOwnerId: null } : {})
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        action: transitionAction,
        reason: rejectionReason,
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Ward Officer',
        role: Role.WARD_OFFICER,
        action: action === 'APPROVE' ? 'APPROVED_RESOLUTION' : 'REJECTED_RESOLUTION',
        fromStatus: prevStatus,
        toStatus: nextStatus,
        reason: rejectionReason
      }
    });

    return res.status(200).json({ success: true, status: nextStatus });
  } catch (error) {
    next(error);
  }
}

export async function forwardComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const { targetWardNodeId, reason } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);

    // Block if a pending closure proposal exists
    if (complaint.pendingClosureProposalId) {
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Action blocked: Complaint has a pending closure proposal awaiting second approval',
        requestId: req.id
      });
    }

    // Block if another forward is already PENDING (enforce one pending forward per complaint)
    const existingPendingForward = await prisma.forward.findFirst({
      where: { complaintId: complaint.id, status: ForwardStatus.PENDING }
    });
    if (existingPendingForward) {
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Action blocked: Complaint already has a pending forward awaiting response',
        requestId: req.id
      });
    }

    // Validate targetWardNodeId: must be an active ward in the same tenant and different from current ward
    const targetWard = await prisma.orgNode.findFirst({
      where: {
        id: targetWardNodeId,
        tenantId: complaint.tenantId,
        type: 'WARD',
        active: true
      }
    });
    if (!targetWard || targetWard.id === complaint.wardNodeId) {
      return res.status(400).json({
        code: 'INVALID_TARGET_WARD',
        message: 'Target ward must be an active ward in the same tenant and different from current ward',
        requestId: req.id
      });
    }

    const prevWardId = complaint.wardNodeId;
    const prevStatus = complaint.currentStatus;
    const isUnderArb = complaint.isUnderArbitration;

    if (isUnderArb) {
      if (!complaint.arbitrationNodeId) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Complaint is under arbitration but has no arbitration node assigned',
          requestId: req.id
        });
      }

      const authorized = await canUserArbitrate(
        prisma,
        complaint.tenantId,
        req.user!.userId,
        req.userScope!.roles,
        complaint.arbitrationNodeId
      );

      if (!authorized) {
        return res.status(403).json({
          code: 'FORBIDDEN',
          message: 'Only the arbitrating officer for this complaint may re-forward it',
          requestId: req.id
        });
      }

      // Validate through central validator with action 'ARBITRATION_FORWARD'
      await validateStatusTransition(prisma, {
        tenantId: complaint.tenantId,
        complaint: {
          ...complaint,
          isUnderArbitration: true
        },
        action: 'ARBITRATION_FORWARD',
        targetStatus: ComplaintStatus.SUBMITTED,
        actor: {
          userId: req.user!.userId,
          roles: req.userScope!.roles
        },
        reason
      });

      // Arbitration re-forward is allowed even if forward limit reached, but still increments count
      const newForwardCount = complaint.forwardCount + 1;

      const updateResult = await prisma.complaint.updateMany({
        where: {
          id: complaint.id,
          currentStatus: prevStatus
        },
        data: {
          wardNodeId: targetWardNodeId,
          currentOwnerId: null,
          currentStatus: ComplaintStatus.SUBMITTED,
          forwardCount: newForwardCount,
          isUnderArbitration: false,
          arbitrationNodeId: null
        }
      });

      if (updateResult.count === 0) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Complaint status was modified by another concurrent request',
          requestId: req.id
        });
      }

      await prisma.forward.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          fromWardId: prevWardId,
          toWardId: targetWardNodeId,
          forwardedById: req.user!.userId,
          reason,
          status: ForwardStatus.PENDING,
          pendingComplaintId: complaint.id
        }
      });

      await prisma.complaintEvent.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          actorId: req.user!.userId,
          actorName: 'Arbitrating Officer',
          role: req.userScope!.roles[0],
          action: 'ARBITRATION_FORWARDED',
          fromStatus: prevStatus,
          toStatus: ComplaintStatus.SUBMITTED,
          reason,
          metadata: JSON.stringify({
            arbitrationReForward: true,
            targetWardNodeId,
            forwardCount: newForwardCount
          })
        }
      });

      return res.status(200).json({
        success: true,
        forwardCount: newForwardCount,
        targetWardNodeId
      });
    }

    // Normal forward flow (not under arbitration)
    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'FORWARD',
      targetStatus: ComplaintStatus.SUBMITTED,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      },
      reason
    });

    const maxForwardLimit = await getSetting(prisma, complaint.tenantId, 'max_forward_count');
    if (complaint.forwardCount >= maxForwardLimit) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: complaint.currentStatus,
        toStatus: ComplaintStatus.SUBMITTED,
        action: 'FORWARD',
        reason,
        code: 'INVALID_TRANSITION',
        error: `Maximum allowed forward limit (${maxForwardLimit}) has been reached for this complaint`
      });

      return res.status(400).json({
        code: 'FORWARD_LIMIT_REACHED',
        message: `Maximum allowed forward limit (${maxForwardLimit}) has been reached for this complaint`,
        requestId: req.id
      });
    }

    const newForwardCount = complaint.forwardCount + 1;

    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        wardNodeId: targetWardNodeId,
        currentOwnerId: null,
        currentStatus: ComplaintStatus.SUBMITTED,
        forwardCount: newForwardCount
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.SUBMITTED,
        action: 'FORWARD',
        reason,
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.forward.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        fromWardId: prevWardId,
        toWardId: targetWardNodeId,
        forwardedById: req.user!.userId,
        reason,
        status: ForwardStatus.PENDING,
        pendingComplaintId: complaint.id
      }
    });

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Ward Officer',
        role: Role.WARD_OFFICER,
        action: 'FORWARDED',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.SUBMITTED,
        reason
      }
    });

    return res.status(200).json({
      success: true,
      forwardCount: newForwardCount,
      targetWardNodeId
    });
  } catch (error) {
    next(error);
  }
}

export async function holdComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const reason = (req.body.reasonCode || req.body.reason) as string;
    const { expectedResumeDate, note } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'HOLD',
      targetStatus: ComplaintStatus.ON_HOLD,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      },
      reason
    });

    // Validate reason code against configured list
    const allowedHoldReasons = await getHoldReasons(prisma, complaint.tenantId);
    if (!allowedHoldReasons.includes(reason)) {
      return res.status(400).json({
        code: 'INVALID_REASON_CODE',
        message: `Invalid hold reason code '${reason}'. Allowed codes: ${allowedHoldReasons.join(', ')}`,
        requestId: req.id
      });
    }

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        currentStatus: ComplaintStatus.ON_HOLD,
        statusBeforeHold: prevStatus
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.ON_HOLD,
        action: 'HOLD',
        reason,
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.hold.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        holdById: req.user!.userId,
        reason,
        previousStatus: prevStatus,
        expectedResumeDate: expectedResumeDate ? new Date(expectedResumeDate) : null
      }
    });

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Ward Officer',
        role: Role.WARD_OFFICER,
        action: 'PUT_ON_HOLD',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.ON_HOLD,
        reason: note ? `${reason}: ${note}` : reason
      }
    });

    return res.status(200).json({ success: true, status: ComplaintStatus.ON_HOLD });
  } catch (error) {
    next(error);
  }
}

export async function resumeComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id },
      include: {
        holds: {
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      }
    });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Target status is exactly the status the complaint had before ON_HOLD
    const exactResumeStatus = complaint.statusBeforeHold || complaint.holds[0]?.previousStatus || ComplaintStatus.ASSIGNED;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'RESUME',
      targetStatus: exactResumeStatus,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      }
    });

    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: ComplaintStatus.ON_HOLD
      },
      data: {
        currentStatus: exactResumeStatus,
        statusBeforeHold: null
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: complaint.currentStatus,
        toStatus: exactResumeStatus,
        action: 'RESUME',
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    if (complaint.holds[0]) {
      await prisma.hold.update({
        where: { id: complaint.holds[0].id },
        data: {
          resumedById: req.user!.userId,
          resumedAt: new Date()
        }
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Ward Officer',
        role: Role.WARD_OFFICER,
        action: 'RESUMED_FROM_HOLD',
        fromStatus: ComplaintStatus.ON_HOLD,
        toStatus: exactResumeStatus
      }
    });

    return res.status(200).json({ success: true, status: exactResumeStatus });
  } catch (error) {
    next(error);
  }
}

export async function closeComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const { closureType } = req.body;
    const reason = (req.body.reasonCode || req.body.reason) as string;
    const note = req.body.note as string | undefined;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    const targetStatus = closureType as ComplaintStatus;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'CLOSE',
      targetStatus,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      },
      reason
    });

    // Validate reason code against configured list
    const allowedClosureReasons = await getClosureReasons(prisma, complaint.tenantId);
    if (!allowedClosureReasons.includes(reason)) {
      return res.status(400).json({
        code: 'INVALID_REASON_CODE',
        message: `Invalid closure reason code '${reason}'. Allowed codes: ${allowedClosureReasons.join(', ')}`,
        requestId: req.id
      });
    }

    const prevStatus = complaint.currentStatus;

    // Check if second approval is configured for this closure type
    const secondApprovalRequiredMap = await getSetting(prisma, complaint.tenantId, 'closure_second_approval_required');
    const closureKey = targetStatus.replace(/^CLOSED_/, '');
    const isSecondApprovalRequiredForType = Boolean(
      typeof secondApprovalRequiredMap === 'object' &&
      secondApprovalRequiredMap !== null &&
      (secondApprovalRequiredMap[targetStatus] || secondApprovalRequiredMap[closureKey])
    );

    const isWardOfficerOnly = req.userScope!.roles.includes(Role.WARD_OFFICER) &&
      !req.userScope!.roles.some((r) => ([Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN] as Role[]).includes(r));

    if (isWardOfficerOnly && isSecondApprovalRequiredForType) {
      if (complaint.pendingClosureProposalId) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'A closure proposal is already pending for this complaint',
          requestId: req.id
        });
      }

      const proposal = await prisma.closureProposal.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          proposedById: req.user!.userId,
          proposedClosure: targetStatus,
          reason,
          status: ProposalStatus.PENDING,
          pendingComplaintId: complaint.id
        }
      });

      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { pendingClosureProposalId: proposal.id }
      });

      await prisma.complaintEvent.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          actorId: req.user!.userId,
          actorName: 'Ward Officer',
          role: Role.WARD_OFFICER,
          action: 'CLOSURE_PROPOSED',
          fromStatus: prevStatus,
          toStatus: prevStatus,
          reason,
          metadata: JSON.stringify({ proposedClosure: targetStatus, proposalId: proposal.id })
        }
      });

      return res.status(200).json({
        success: true,
        status: prevStatus,
        pendingApproval: true
      });
    }

    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        currentStatus: targetStatus,
        pendingClosureProposalId: null
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: targetStatus,
        action: 'CLOSE',
        reason,
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Civic Officer',
        role: req.userScope!.roles[0],
        action: `CLOSED_${closureType}`,
        fromStatus: prevStatus,
        toStatus: targetStatus,
        reason: note ? `${reason}: ${note}` : reason
      }
    });

    return res.status(200).json({
      success: true,
      status: targetStatus,
      pendingApproval: false
    });
  } catch (error) {
    next(error);
  }
}

export async function reopenComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const reason = (req.body.reasonCode || req.body.reason) as string;
    const note = req.body.note as string | undefined;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);
    if (await checkActionBlocked(complaint, req, res)) return;

    // Validate transition
    await validateStatusTransition(prisma, {
      tenantId: complaint.tenantId,
      complaint,
      action: 'REOPEN',
      targetStatus: ComplaintStatus.REOPENED,
      actor: {
        userId: req.user!.userId,
        roles: req.userScope!.roles
      },
      reason
    });

    // Validate reason code against configured list
    const allowedReopenReasons = await getReopenReasons(prisma, complaint.tenantId);
    if (!allowedReopenReasons.includes(reason)) {
      return res.status(400).json({
        code: 'INVALID_REASON_CODE',
        message: `Invalid reopen reason code '${reason}'. Allowed codes: ${allowedReopenReasons.join(', ')}`,
        requestId: req.id
      });
    }

    const prevStatus = complaint.currentStatus;
    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: {
        currentStatus: ComplaintStatus.REOPENED,
        currentOwnerId: null
      }
    });

    if (updateResult.count === 0) {
      await logRejectedTransition(prisma, {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0] || 'UNKNOWN',
        complaintId: complaint.id,
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.REOPENED,
        action: 'REOPEN',
        reason,
        code: 'INVALID_TRANSITION',
        error: 'Concurrent status modification detected'
      });
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Complaint status was modified by another concurrent request',
        requestId: req.id
      });
    }

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Civic Officer',
        role: req.userScope!.roles[0],
        action: 'REOPENED',
        fromStatus: prevStatus,
        toStatus: ComplaintStatus.REOPENED,
        reason: note ? `${reason}: ${note}` : reason
      }
    });

    return res.status(200).json({ success: true, status: ComplaintStatus.REOPENED });
  } catch (error) {
    next(error);
  }
}

export async function uploadEvidence(req: Request, res: Response, next: NextFunction) {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({
        code: 'FILE_REQUIRED',
        message: 'Evidence image file must be uploaded',
        requestId: req.id
      });
    }

    const { kind, latitude, longitude, accuracy, mockLocationFlag, capturedAtDevice, clientSha256: _clientSha256 } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);

    const serverSha256 = computeSha256(file.buffer);
    const pHash = computePerceptualHash(file.buffer);

    // Check for exact duplicate photo in tenant
    const existingPhoto = await prisma.complaintAttachment.findFirst({
      where: {
        tenantId: complaint.tenantId,
        sha256: serverSha256
      }
    });

    if (existingPhoto) {
      // Create an integrity flag for reused photo!
      await prisma.integrityFlag.create({
        data: {
          tenantId: complaint.tenantId,
          type: 'PHOTO_REUSE',
          severity: Priority.HIGH,
          subjectUserId: req.user!.userId,
          complaintId: complaint.id,
          evidenceRefs: JSON.stringify({ sha256: serverSha256, originalAttachmentId: existingPhoto.id }),
          status: 'OPEN'
        }
      });
    }

    const storageKey = await storageService.saveFile(file.buffer, file.originalname);

    const attachment = await prisma.complaintAttachment.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        kind,
        storageKey,
        sha256: serverSha256,
        perceptualHash: pHash,
        latitude: Number(latitude) || null,
        longitude: Number(longitude) || null,
        accuracy: Number(accuracy) || null,
        mockLocationFlag: mockLocationFlag === 'true' || mockLocationFlag === true,
        capturedAtDevice: capturedAtDevice ? new Date(capturedAtDevice) : new Date(),
        receivedAtServer: new Date()
      }
    });

    return res.status(201).json({
      id: attachment.id,
      kind: attachment.kind,
      signedUrl: storageService.generateSignedUrl(attachment.storageKey),
      sha256: attachment.sha256,
      perceptualHash: attachment.perceptualHash,
      latitude: attachment.latitude,
      longitude: attachment.longitude,
      accuracy: attachment.accuracy,
      mockLocationFlag: attachment.mockLocationFlag,
      deviceId: attachment.deviceId,
      capturedAtDevice: attachment.capturedAtDevice.toISOString(),
      receivedAtServer: attachment.receivedAtServer.toISOString()
    });
  } catch (error) {
    next(error);
  }
}

export async function revealCitizenPhone(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const complaint = await prisma.complaint.findUnique({
      where: { id }
    });

    if (!complaint) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Complaint not found',
        requestId: req.id
      });
    }

    assertComplaintInScope(complaint, req.userScope!);

    // Role check: Only WARD_OFFICER, ZONE_OFFICER, COMMISSIONER, SUPER_ADMIN
    const allowedRoles: Role[] = [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN];
    if (!hasAnyRole(req.user!.roles as Role[], allowedRoles)) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'You do not have permission to reveal citizen contact details',
        requestId: req.id
      });
    }

    // Write audit log entry (mandatory audit logging with reason)
    await prisma.auditLog.create({
      data: {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.user!.roles[0],
        action: 'CITIZEN_PHONE_REVEALED',
        entityType: 'COMPLAINT',
        entityId: complaint.id,
        details: JSON.stringify({
          reason,
          revealedByUserId: req.user!.userId
        })
      }
    });

    const citizenPhone = complaint.citizenPhoneEncrypted.startsWith('enc_')
      ? `+91${complaint.citizenPhoneEncrypted.replace('enc_', '')}`
      : complaint.citizenPhoneEncrypted;

    return res.status(200).json({
      complaintId: complaint.id,
      citizenPhone,
      revealedAt: new Date().toISOString()
    });
  } catch (error) {
    next(error);
  }
}

export async function respondForward(req: Request, res: Response, next: NextFunction) {
  try {
    const { action, reason } = req.body;
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id },
      include: {
        forwards: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    if (!complaint) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
    }

    const pendingForward = complaint.forwards.find((f) => f.status === ForwardStatus.PENDING);
    if (!pendingForward) {
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'No pending forward exists for this complaint',
        requestId: req.id
      });
    }

    // Role check: Only an officer of the receiving ward (or manager covering receiving ward)
    const canActOnToWard = req.userScope!.isCityWide || req.userScope!.allowedWardNodeIds.includes(pendingForward.toWardId);
    if (!canActOnToWard) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Only an officer authorized for the receiving ward may respond to this forward',
        requestId: req.id
      });
    }

    if (action === 'ACCEPT') {
      const updateForward = await prisma.forward.updateMany({
        where: { id: pendingForward.id, status: ForwardStatus.PENDING },
        data: {
          status: ForwardStatus.ACCEPTED,
          pendingComplaintId: null,
          outcomeNotes: reason || 'Accepted by receiving ward'
        }
      });

      if (updateForward.count === 0) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Forward has already been responded to',
          requestId: req.id
        });
      }

      await prisma.complaintEvent.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          actorId: req.user!.userId,
          actorName: 'Ward Officer',
          role: req.userScope!.roles[0],
          action: 'FORWARD_ACCEPTED',
          fromStatus: complaint.currentStatus,
          toStatus: complaint.currentStatus,
          reason: reason || 'Forward accepted'
        }
      });

      return res.status(200).json({
        success: true,
        forwardStatus: ForwardStatus.ACCEPTED,
        currentWardId: pendingForward.toWardId
      });
    }

    if (action === 'REJECT_TO_ZONE') {
      if (!reason || !reason.trim()) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Reason is mandatory when rejecting a forward back for arbitration',
          requestId: req.id
        });
      }

      const ncaNode = await findNearestCommonAncestor(
        prisma,
        complaint.tenantId,
        pendingForward.fromWardId,
        pendingForward.toWardId
      );

      const updateForward = await prisma.forward.updateMany({
        where: { id: pendingForward.id, status: ForwardStatus.PENDING },
        data: {
          status: ForwardStatus.REJECTED,
          outcomeNotes: reason,
          pendingComplaintId: null
        }
      });

      if (updateForward.count === 0) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Forward has already been responded to',
          requestId: req.id
        });
      }

      await prisma.complaint.update({
        where: { id: complaint.id },
        data: {
          isUnderArbitration: true,
          arbitrationNodeId: ncaNode.id
        }
      });

      await prisma.complaintEvent.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          actorId: req.user!.userId,
          actorName: 'Ward Officer',
          role: req.userScope!.roles[0],
          action: 'FORWARD_REJECTED',
          fromStatus: complaint.currentStatus,
          toStatus: complaint.currentStatus,
          reason,
          metadata: JSON.stringify({
            arbitrationNodeId: ncaNode.id,
            arbitrationNodeType: ncaNode.type,
            arbitrationNodePath: ncaNode.path
          })
        }
      });

      return res.status(200).json({
        success: true,
        forwardStatus: ForwardStatus.REJECTED,
        isUnderArbitration: true,
        arbitrationNodeId: ncaNode.id
      });
    }

    return res.status(400).json({
      code: 'INVALID_ACTION',
      message: 'Action must be ACCEPT or REJECT_TO_ZONE',
      requestId: req.id
    });
  } catch (error) {
    next(error);
  }
}

export async function approveClosure(req: Request, res: Response, next: NextFunction) {
  try {
    const decision = (req.body.decision || req.body.action) as string;
    const note = (req.body.note || req.body.reason) as string | undefined;
    const complaint = await prisma.complaint.findUnique({
      where: { id: req.params.id },
      include: {
        closureProposals: {
          where: { status: ProposalStatus.PENDING },
          take: 1
        }
      }
    });

    if (!complaint) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
    }

    const proposal = complaint.closureProposals[0];
    if (!proposal) {
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'No pending closure proposal exists for this complaint',
        requestId: req.id
      });
    }

    // Separation of duties: proposer cannot approve or reject
    if (proposal.proposedById === req.user!.userId) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Separation of duties: The proposer cannot approve or reject their own closure proposal',
        requestId: req.id
      });
    }

    // Role check against closure_second_approval_roles
    const allowedApprovalRoles = await getSetting(prisma, complaint.tenantId, 'closure_second_approval_roles');
    const hasAllowedRole = req.userScope!.roles.some((r) => (allowedApprovalRoles as string[]).includes(r));
    if (!hasAllowedRole) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Your role is not authorized to approve closure proposals',
        requestId: req.id
      });
    }

    // Must be in scope
    assertComplaintInScope(complaint, req.userScope!);

    if (decision === 'APPROVE') {
      await validateStatusTransition(prisma, {
        tenantId: complaint.tenantId,
        complaint: {
          ...complaint,
          proposerId: proposal.proposedById
        },
        action: 'CLOSE_APPROVE',
        targetStatus: proposal.proposedClosure,
        actor: {
          userId: req.user!.userId,
          roles: req.userScope!.roles
        },
        reason: note || proposal.reason,
        extraContext: { proposerId: proposal.proposedById }
      });

      const updateProposal = await prisma.closureProposal.updateMany({
        where: { id: proposal.id, status: ProposalStatus.PENDING },
        data: {
          status: ProposalStatus.APPROVED,
          approvedById: req.user!.userId,
          decisionNote: note || null,
          decidedAt: new Date(),
          pendingComplaintId: null
        }
      });

      if (updateProposal.count === 0) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Closure proposal has already been decided',
          requestId: req.id
        });
      }

      await prisma.complaint.update({
        where: { id: complaint.id },
        data: {
          currentStatus: proposal.proposedClosure,
          pendingClosureProposalId: null
        }
      });

      await prisma.complaintEvent.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          actorId: req.user!.userId,
          actorName: 'Civic Approver',
          role: req.userScope!.roles[0],
          action: 'CLOSURE_APPROVED',
          fromStatus: complaint.currentStatus,
          toStatus: proposal.proposedClosure,
          reason: note || proposal.reason
        }
      });

      return res.status(200).json({
        success: true,
        status: proposal.proposedClosure,
        proposalStatus: ProposalStatus.APPROVED,
        newStatus: proposal.proposedClosure
      });
    }

    if (decision === 'REJECT') {
      if (!note || !note.trim()) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Reason note is mandatory when rejecting a closure proposal',
          requestId: req.id
        });
      }

      const updateProposal = await prisma.closureProposal.updateMany({
        where: { id: proposal.id, status: ProposalStatus.PENDING },
        data: {
          status: ProposalStatus.REJECTED,
          approvedById: req.user!.userId,
          decisionNote: note,
          decidedAt: new Date(),
          pendingComplaintId: null
        }
      });

      if (updateProposal.count === 0) {
        return res.status(400).json({
          code: 'INVALID_TRANSITION',
          message: 'Closure proposal has already been decided',
          requestId: req.id
        });
      }

      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { pendingClosureProposalId: null }
      });

      await prisma.complaintEvent.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          actorId: req.user!.userId,
          actorName: 'Civic Approver',
          role: req.userScope!.roles[0],
          action: 'CLOSURE_REJECTED',
          fromStatus: complaint.currentStatus,
          toStatus: complaint.currentStatus,
          reason: note
        }
      });

      return res.status(200).json({
        success: true,
        status: complaint.currentStatus,
        proposalStatus: ProposalStatus.REJECTED,
        currentStatus: complaint.currentStatus
      });
    }

    return res.status(400).json({
      code: 'INVALID_ACTION',
      message: 'Decision must be APPROVE or REJECT',
      requestId: req.id
    });
  } catch (error) {
    next(error);
  }
}

export async function escalateComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const { targetLevel, targetNodeId, targetRole, reason } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
    }

    assertComplaintInScope(complaint, req.userScope!);

    if (!reason || !reason.trim()) {
      return res.status(400).json({
        code: 'INVALID_TRANSITION',
        message: 'Reason is mandatory for manual escalation',
        requestId: req.id
      });
    }

    const { targetNode, escalatedToRole } = await resolveEscalationTarget(
      prisma,
      complaint.tenantId,
      complaint.wardNodeId,
      req.user!.userId,
      req.userScope!.roles,
      { targetLevel, targetNodeId, targetRole }
    );

    await prisma.escalationEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        targetNodeId: targetNode.id,
        escalatedToRole,
        notes: reason
      }
    });

    await prisma.complaintEvent.create({
      data: {
        tenantId: complaint.tenantId,
        complaintId: complaint.id,
        actorId: req.user!.userId,
        actorName: 'Civic Officer',
        role: req.userScope!.roles[0],
        action: 'ESCALATED',
        fromStatus: complaint.currentStatus,
        toStatus: complaint.currentStatus,
        reason,
        metadata: JSON.stringify({
          targetNodeId: targetNode.id,
          targetNodeType: targetNode.type,
          targetNodeName: targetNode.name,
          escalatedToRole
        })
      }
    });

    await prisma.auditLog.create({
      data: {
        tenantId: complaint.tenantId,
        actorId: req.user!.userId,
        actorRole: req.userScope!.roles[0],
        action: 'COMPLAINT_ESCALATED',
        entityType: 'COMPLAINT',
        entityId: complaint.id,
        details: JSON.stringify({
          targetNodeId: targetNode.id,
          targetNodeType: targetNode.type,
          escalatedToRole,
          reason
        })
      }
    });

    return res.status(200).json({
      success: true,
      targetNodeId: targetNode.id,
      targetLevel: targetNode.type,
      escalatedToRole,
      targetRole: escalatedToRole
    });
  } catch (error) {
    next(error);
  }
}
