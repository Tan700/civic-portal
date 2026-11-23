import { PrismaClient, Role, ComplaintStatus, StatusTransition } from '@prisma/client';
import { logger } from '../utils/logger.js';

export interface TransitionContext {
  tenantId: string;
  complaint: {
    id: string;
    currentStatus: ComplaintStatus;
    wardNodeId?: string;
    currentOwnerId?: string | null;
    statusBeforeHold?: ComplaintStatus | null;
    forwardCount?: number;
    resolverId?: string | null;
    proposerId?: string | null;
    isUnderArbitration?: boolean;
    arbitrationNodeId?: string | null;
    pendingClosureProposalId?: string | null;
  };
  action: string;
  targetStatus: ComplaintStatus;
  actor: {
    userId: string;
    roles: Role[];
  };
  reason?: string;
  extraContext?: Record<string, any>;
}

export class TransitionError extends Error {
  public readonly code: 'INVALID_TRANSITION' | 'FORBIDDEN';
  public readonly statusCode: number;

  constructor(message: string, code: 'INVALID_TRANSITION' | 'FORBIDDEN', statusCode: number) {
    super(message);
    this.name = 'TransitionError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export async function logRejectedTransition(
  prisma: PrismaClient,
  params: {
    tenantId: string;
    actorId: string;
    actorRole: string;
    complaintId: string;
    fromStatus: ComplaintStatus;
    toStatus: ComplaintStatus;
    action: string;
    reason?: string | null;
    code: 'INVALID_TRANSITION' | 'FORBIDDEN';
    error: string;
  }
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        tenantId: params.tenantId,
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: 'REJECTED_TRANSITION',
        entityType: 'COMPLAINT',
        entityId: params.complaintId,
        details: JSON.stringify({
          action: params.action,
          fromStatus: params.fromStatus,
          toStatus: params.toStatus,
          reason: params.reason || null,
          rejectionCode: params.code,
          error: params.error
        })
      }
    });
  } catch (err) {
    logger.error({ err, params }, 'Failed to record rejected transition to audit_log');
  }
}

export async function validateStatusTransition(
  prisma: PrismaClient,
  ctx: TransitionContext
): Promise<StatusTransition> {
  const { tenantId, complaint, action, targetStatus, actor, reason, extraContext } = ctx;
  const actorRoleStr = actor.roles[0] || 'UNKNOWN';

  // 1. Look for transitions matching the action in this tenant
  const transitionsForAction = await prisma.statusTransition.findMany({
    where: {
      tenantId,
      action
    }
  });

  // Check if any rule for this action matches the complaint's currentStatus and targetStatus
  const matchingRule = transitionsForAction.find(
    (t) => t.fromStatus === complaint.currentStatus && t.toStatus === targetStatus
  );

  if (!matchingRule) {
    const errorMsg = `Illegal status transition: cannot perform action '${action}' from '${complaint.currentStatus}' to '${targetStatus}'`;
    logger.warn({ ctx, error: errorMsg }, 'Illegal status transition rejected: INVALID_TRANSITION');

    await logRejectedTransition(prisma, {
      tenantId,
      actorId: actor.userId,
      actorRole: actorRoleStr,
      complaintId: complaint.id,
      fromStatus: complaint.currentStatus,
      toStatus: targetStatus,
      action,
      reason,
      code: 'INVALID_TRANSITION',
      error: errorMsg
    });

    throw new TransitionError(errorMsg, 'INVALID_TRANSITION', 400);
  }

  // 2. Role authorization check
  const isRoleAllowed = actor.roles.some((r) => matchingRule.allowedRoles.includes(r));
  if (!isRoleAllowed) {
    const errorMsg = `Role(s) [${actor.roles.join(', ')}] not authorized to execute action '${action}' from '${complaint.currentStatus}' to '${targetStatus}'`;
    logger.warn({ ctx, error: errorMsg }, 'Illegal status transition rejected: FORBIDDEN');

    await logRejectedTransition(prisma, {
      tenantId,
      actorId: actor.userId,
      actorRole: actorRoleStr,
      complaintId: complaint.id,
      fromStatus: complaint.currentStatus,
      toStatus: targetStatus,
      action,
      reason,
      code: 'FORBIDDEN',
      error: errorMsg
    });

    throw new TransitionError(errorMsg, 'FORBIDDEN', 403);
  }

  // 3. Extra rules verification
  if (matchingRule.extraRules) {
    try {
      const rules = JSON.parse(matchingRule.extraRules);

      // Mandatory reason rule
      if (rules.requiresReason && (!reason || !reason.trim())) {
        const errorMsg = `Reason is mandatory for action '${action}'`;
        logger.warn({ ctx, error: errorMsg }, 'Illegal status transition rejected: MISSING_REASON');

        await logRejectedTransition(prisma, {
          tenantId,
          actorId: actor.userId,
          actorRole: actorRoleStr,
          complaintId: complaint.id,
          fromStatus: complaint.currentStatus,
          toStatus: targetStatus,
          action,
          reason,
          code: 'INVALID_TRANSITION',
          error: errorMsg
        });

        throw new TransitionError(errorMsg, 'INVALID_TRANSITION', 400);
      }

      // Arbitration requirement rule
      if (rules.requiresArbitration && !complaint.isUnderArbitration) {
        const errorMsg = `Action '${action}' requires complaint to be under arbitration`;
        logger.warn({ ctx, error: errorMsg }, 'Illegal status transition rejected: REQUIRES_ARBITRATION');

        await logRejectedTransition(prisma, {
          tenantId,
          actorId: actor.userId,
          actorRole: actorRoleStr,
          complaintId: complaint.id,
          fromStatus: complaint.currentStatus,
          toStatus: targetStatus,
          action,
          reason,
          code: 'INVALID_TRANSITION',
          error: errorMsg
        });

        throw new TransitionError(errorMsg, 'INVALID_TRANSITION', 400);
      }

      // Separation of duties rule (resolver cannot approve)
      if (rules.disallowResolverApproval) {
        const resolverId = extraContext?.resolverId || complaint.resolverId || complaint.currentOwnerId;
        if (resolverId && resolverId === actor.userId) {
          const errorMsg = 'Separation of duties: The resolver cannot approve their own resolution';
          logger.warn({ ctx, error: errorMsg }, 'Illegal status transition rejected: SEPARATION_OF_DUTIES');

          await logRejectedTransition(prisma, {
            tenantId,
            actorId: actor.userId,
            actorRole: actorRoleStr,
            complaintId: complaint.id,
            fromStatus: complaint.currentStatus,
            toStatus: targetStatus,
            action,
            reason,
            code: 'FORBIDDEN',
            error: errorMsg
          });

          throw new TransitionError(errorMsg, 'FORBIDDEN', 403);
        }
      }

      // Separation of duties rule for closure approval (proposer cannot approve)
      if (rules.disallowProposerApproval) {
        const proposerId = extraContext?.proposerId || complaint.proposerId;
        if (proposerId && proposerId === actor.userId) {
          const errorMsg = 'Separation of duties: The proposer cannot approve their own closure proposal';
          logger.warn({ ctx, error: errorMsg }, 'Illegal status transition rejected: SEPARATION_OF_DUTIES');

          await logRejectedTransition(prisma, {
            tenantId,
            actorId: actor.userId,
            actorRole: actorRoleStr,
            complaintId: complaint.id,
            fromStatus: complaint.currentStatus,
            toStatus: targetStatus,
            action,
            reason,
            code: 'FORBIDDEN',
            error: errorMsg
          });

          throw new TransitionError(errorMsg, 'FORBIDDEN', 403);
        }
      }
    } catch (e) {
      if (e instanceof TransitionError) throw e;
      logger.error({ e, extraRules: matchingRule.extraRules }, 'Error parsing extraRules JSON');
    }
  }

  return matchingRule;
}

export const LIFECYCLE_TRANSITIONS = [
  // 1. MARK_SEEN: SUBMITTED -> SEEN
  {
    fromStatus: ComplaintStatus.SUBMITTED,
    toStatus: ComplaintStatus.SEEN,
    action: 'MARK_SEEN',
    allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
    extraRules: null
  },
  // 2. ASSIGN: SUBMITTED, SEEN, REOPENED, ASSIGNED -> ASSIGNED
  {
    fromStatus: ComplaintStatus.SUBMITTED,
    toStatus: ComplaintStatus.ASSIGNED,
    action: 'ASSIGN',
    allowedRoles: [Role.WARD_OFFICER, Role.SUPER_ADMIN],
    extraRules: null
  },
  {
    fromStatus: ComplaintStatus.SEEN,
    toStatus: ComplaintStatus.ASSIGNED,
    action: 'ASSIGN',
    allowedRoles: [Role.WARD_OFFICER, Role.SUPER_ADMIN],
    extraRules: null
  },
  {
    fromStatus: ComplaintStatus.REOPENED,
    toStatus: ComplaintStatus.ASSIGNED,
    action: 'ASSIGN',
    allowedRoles: [Role.WARD_OFFICER, Role.SUPER_ADMIN],
    extraRules: null
  },
  {
    fromStatus: ComplaintStatus.ASSIGNED,
    toStatus: ComplaintStatus.ASSIGNED,
    action: 'ASSIGN',
    allowedRoles: [Role.WARD_OFFICER, Role.SUPER_ADMIN],
    extraRules: null
  },
  // 3. SELF_ACCEPT: SUBMITTED, SEEN -> ASSIGNED
  {
    fromStatus: ComplaintStatus.SUBMITTED,
    toStatus: ComplaintStatus.ASSIGNED,
    action: 'SELF_ACCEPT',
    allowedRoles: [Role.FIELD_OFFICER],
    extraRules: null
  },
  {
    fromStatus: ComplaintStatus.SEEN,
    toStatus: ComplaintStatus.ASSIGNED,
    action: 'SELF_ACCEPT',
    allowedRoles: [Role.FIELD_OFFICER],
    extraRules: null
  },
  // 4. CHECKIN: ASSIGNED -> IN_PROGRESS
  {
    fromStatus: ComplaintStatus.ASSIGNED,
    toStatus: ComplaintStatus.IN_PROGRESS,
    action: 'CHECKIN',
    allowedRoles: [Role.FIELD_OFFICER],
    extraRules: null
  },
  // 5. RESOLVE: IN_PROGRESS -> RESOLVED_PENDING_APPROVAL
  {
    fromStatus: ComplaintStatus.IN_PROGRESS,
    toStatus: ComplaintStatus.RESOLVED_PENDING_APPROVAL,
    action: 'RESOLVE',
    allowedRoles: [Role.FIELD_OFFICER],
    extraRules: null
  },
  // 6. CANNOT_RESOLVE: IN_PROGRESS, ASSIGNED -> SUBMITTED
  {
    fromStatus: ComplaintStatus.IN_PROGRESS,
    toStatus: ComplaintStatus.SUBMITTED,
    action: 'CANNOT_RESOLVE',
    allowedRoles: [Role.FIELD_OFFICER],
    extraRules: JSON.stringify({ requiresReason: true })
  },
  {
    fromStatus: ComplaintStatus.ASSIGNED,
    toStatus: ComplaintStatus.SUBMITTED,
    action: 'CANNOT_RESOLVE',
    allowedRoles: [Role.FIELD_OFFICER],
    extraRules: JSON.stringify({ requiresReason: true })
  },
  // 7. REVIEW_APPROVE: RESOLVED_PENDING_APPROVAL -> RESOLVED
  {
    fromStatus: ComplaintStatus.RESOLVED_PENDING_APPROVAL,
    toStatus: ComplaintStatus.RESOLVED,
    action: 'REVIEW_APPROVE',
    allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
    extraRules: JSON.stringify({ disallowResolverApproval: true })
  },
  // 8. REVIEW_REJECT: RESOLVED_PENDING_APPROVAL -> REOPENED
  {
    fromStatus: ComplaintStatus.RESOLVED_PENDING_APPROVAL,
    toStatus: ComplaintStatus.REOPENED,
    action: 'REVIEW_REJECT',
    allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
    extraRules: JSON.stringify({ requiresReason: true })
  },
  // 9. HOLD: Any open status -> ON_HOLD
  ...[ComplaintStatus.SUBMITTED, ComplaintStatus.SEEN, ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS, ComplaintStatus.REOPENED].map((status) => ({
    fromStatus: status,
    toStatus: ComplaintStatus.ON_HOLD,
    action: 'HOLD',
    allowedRoles: [Role.WARD_OFFICER],
    extraRules: JSON.stringify({ requiresReason: true })
  })),
  // 10. RESUME: ON_HOLD -> previous status
  {
    fromStatus: ComplaintStatus.ON_HOLD,
    toStatus: ComplaintStatus.ASSIGNED,
    action: 'RESUME',
    allowedRoles: [Role.WARD_OFFICER],
    extraRules: null
  },
  {
    fromStatus: ComplaintStatus.ON_HOLD,
    toStatus: ComplaintStatus.SUBMITTED,
    action: 'RESUME',
    allowedRoles: [Role.WARD_OFFICER],
    extraRules: null
  },
  {
    fromStatus: ComplaintStatus.ON_HOLD,
    toStatus: ComplaintStatus.IN_PROGRESS,
    action: 'RESUME',
    allowedRoles: [Role.WARD_OFFICER],
    extraRules: null
  },
  // 11. CLOSE: Any open status -> CLOSED_FAKE, CLOSED_DUPLICATE, CLOSED_NOT_IN_JURISDICTION
  ...[ComplaintStatus.SUBMITTED, ComplaintStatus.SEEN, ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS, ComplaintStatus.REOPENED].flatMap((status) => [
    {
      fromStatus: status,
      toStatus: ComplaintStatus.CLOSED_FAKE,
      action: 'CLOSE',
      allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
      extraRules: JSON.stringify({ requiresReason: true })
    },
    {
      fromStatus: status,
      toStatus: ComplaintStatus.CLOSED_DUPLICATE,
      action: 'CLOSE',
      allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
      extraRules: JSON.stringify({ requiresReason: true })
    },
    {
      fromStatus: status,
      toStatus: ComplaintStatus.CLOSED_NOT_IN_JURISDICTION,
      action: 'CLOSE',
      allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
      extraRules: JSON.stringify({ requiresReason: true })
    }
  ]),
  // 12. REOPEN: RESOLVED or CLOSED_* -> REOPENED
  ...[ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED_FAKE, ComplaintStatus.CLOSED_DUPLICATE, ComplaintStatus.CLOSED_NOT_IN_JURISDICTION].map((status) => ({
    fromStatus: status,
    toStatus: ComplaintStatus.REOPENED,
    action: 'REOPEN',
    allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
    extraRules: JSON.stringify({ requiresReason: true })
  })),
  // 13. FORWARD: Any open status -> SUBMITTED
  ...[ComplaintStatus.SUBMITTED, ComplaintStatus.SEEN, ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS, ComplaintStatus.REOPENED].map((status) => ({
    fromStatus: status,
    toStatus: ComplaintStatus.SUBMITTED,
    action: 'FORWARD',
    allowedRoles: [Role.WARD_OFFICER, Role.SUPER_ADMIN],
    extraRules: JSON.stringify({ requiresReason: true })
  })),
  // 14. ARBITRATION_FORWARD: Any open status -> SUBMITTED (Zone officer / Commissioner re-forward under arbitration)
  ...[ComplaintStatus.SUBMITTED, ComplaintStatus.SEEN, ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS, ComplaintStatus.REOPENED].map((status) => ({
    fromStatus: status,
    toStatus: ComplaintStatus.SUBMITTED,
    action: 'ARBITRATION_FORWARD',
    allowedRoles: [Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
    extraRules: JSON.stringify({ requiresReason: true, requiresArbitration: true })
  })),
  // 15. CLOSE_APPROVE: Any open status -> CLOSED_FAKE, CLOSED_DUPLICATE, CLOSED_NOT_IN_JURISDICTION
  ...[ComplaintStatus.SUBMITTED, ComplaintStatus.SEEN, ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS, ComplaintStatus.REOPENED].flatMap((status) => [
    {
      fromStatus: status,
      toStatus: ComplaintStatus.CLOSED_FAKE,
      action: 'CLOSE_APPROVE',
      allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
      extraRules: JSON.stringify({ disallowProposerApproval: true })
    },
    {
      fromStatus: status,
      toStatus: ComplaintStatus.CLOSED_DUPLICATE,
      action: 'CLOSE_APPROVE',
      allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
      extraRules: JSON.stringify({ disallowProposerApproval: true })
    },
    {
      fromStatus: status,
      toStatus: ComplaintStatus.CLOSED_NOT_IN_JURISDICTION,
      action: 'CLOSE_APPROVE',
      allowedRoles: [Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN],
      extraRules: JSON.stringify({ disallowProposerApproval: true })
    }
  ])
];

export async function seedStatusTransitionsForTenant(prisma: PrismaClient, tenantId: string) {
  for (const t of LIFECYCLE_TRANSITIONS) {
    await prisma.statusTransition.upsert({
      where: {
        tenantId_fromStatus_toStatus_action: {
          tenantId,
          fromStatus: t.fromStatus,
          toStatus: t.toStatus,
          action: t.action
        }
      },
      update: {
        allowedRoles: t.allowedRoles,
        extraRules: t.extraRules
      },
      create: {
        tenantId,
        fromStatus: t.fromStatus,
        toStatus: t.toStatus,
        action: t.action,
        allowedRoles: t.allowedRoles,
        extraRules: t.extraRules
      }
    });
  }
}
