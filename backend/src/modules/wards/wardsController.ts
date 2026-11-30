import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../db/client.js';
import { Role, DeviceStatus, FlagStatus, ForwardStatus, ComplaintStatus } from '@prisma/client';
import { maskPhoneNumber } from '../../utils/logger.js';
import { assertComplaintInScope } from '../../security/scope.js';
import { canUserArbitrate } from '../complaints/complaintsController.js';
import { getSetting } from '../../config/settings.js';

/**
 * Computes the UTC Date representing midnight (start of day) in the tenant timezone
 * using the built-in Intl API with zero external dependencies.
 */
export function getStartOfTenantDay(timeZone: string = 'Asia/Kolkata', refDate: Date = new Date()): Date {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });

  const parts = formatter.formatToParts(refDate);
  const partMap: Record<string, string> = {};
  for (const p of parts) {
    partMap[p.type] = p.value;
  }
  const year = parseInt(partMap.year, 10);
  const month = parseInt(partMap.month, 10) - 1;
  const day = parseInt(partMap.day, 10);

  const utcEstimated = new Date(Date.UTC(year, month, day, 0, 0, 0));
  const tzParts = formatter.formatToParts(utcEstimated);
  const tzMap: Record<string, string> = {};
  for (const p of tzParts) {
    tzMap[p.type] = p.value;
  }
  const tzHour = parseInt(tzMap.hour, 10);
  const tzMinute = parseInt(tzMap.minute, 10);
  const tzDay = parseInt(tzMap.day, 10);

  let minuteDiff = tzHour * 60 + tzMinute;
  if (tzDay > day) {
    minuteDiff += 24 * 60;
  } else if (tzDay < day) {
    minuteDiff -= 24 * 60;
  }

  return new Date(utcEstimated.getTime() - minuteDiff * 60 * 1000);
}

/**
 * GET /wards/forward-targets
 * Lookup wards available for complaint forwarding.
 * Returned targets and canForward flag are strictly consistent with POST /complaints/:id/forward.
 */
export async function getForwardTargets(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = req.user!.tenantId;
    const { currentWardNodeId, complaintId } = req.query as {
      currentWardNodeId?: string;
      complaintId?: string;
    };

    let canForward = true;
    let effectiveCurrentWardId: string | undefined = currentWardNodeId;

    if (complaintId) {
      const complaint = await prisma.complaint.findUnique({
        where: { id: complaintId }
      });

      if (!complaint || complaint.tenantId !== tenantId) {
        return res.status(404).json({
          code: 'NOT_FOUND',
          message: 'Complaint not found',
          requestId: req.id
        });
      }

      // Verify scope
      assertComplaintInScope(complaint, req.userScope!);

      effectiveCurrentWardId = complaint.wardNodeId;

      // 1. Pending closure proposal blocks forward
      if (complaint.pendingClosureProposalId) {
        canForward = false;
      }

      // 2. Already pending forward blocks another forward
      if (canForward) {
        const pendingForward = await prisma.forward.findFirst({
          where: { complaintId: complaint.id, status: ForwardStatus.PENDING }
        });
        if (pendingForward) {
          canForward = false;
        }
      }

      // 3. Status checks
      if (canForward) {
        const openStatuses: ComplaintStatus[] = [
          ComplaintStatus.SUBMITTED,
          ComplaintStatus.SEEN,
          ComplaintStatus.ASSIGNED,
          ComplaintStatus.IN_PROGRESS,
          ComplaintStatus.REOPENED
        ];
        if (!openStatuses.includes(complaint.currentStatus)) {
          canForward = false;
        }
      }

      // 4. Arbitration vs normal forward rules
      if (canForward) {
        if (complaint.isUnderArbitration) {
          if (!complaint.arbitrationNodeId) {
            canForward = false;
          } else {
            const authorized = await canUserArbitrate(
              prisma,
              complaint.tenantId,
              req.user!.userId,
              req.userScope!.roles,
              complaint.arbitrationNodeId
            );
            canForward = authorized;
          }
        } else {
          // Normal forward requires WARD_OFFICER or SUPER_ADMIN
          const allowedRoles: Role[] = [Role.WARD_OFFICER, Role.SUPER_ADMIN];
          const hasRole = req.userScope!.roles.some((r) => allowedRoles.includes(r));
          if (!hasRole) {
            canForward = false;
          } else {
            // Forward limit check
            const maxForwardLimit = await getSetting(prisma, complaint.tenantId, 'max_forward_count');
            if (complaint.forwardCount >= maxForwardLimit) {
              canForward = false;
            }
          }
        }
      }
    } else {
      // No complaintId provided: verify caller role permission
      const eligibleRoles: Role[] = [
        Role.WARD_OFFICER,
        Role.ZONE_OFFICER,
        Role.COMMISSIONER,
        Role.SUPER_ADMIN
      ];
      canForward = req.userScope!.roles.some((r) => eligibleRoles.includes(r));
    }

    if (!canForward) {
      return res.status(200).json({
        canForward: false,
        targets: []
      });
    }

    // Query active destination wards in this tenant
    const targetWards = await prisma.orgNode.findMany({
      where: {
        tenantId,
        type: 'WARD',
        active: true,
        ...(effectiveCurrentWardId ? { id: { not: effectiveCurrentWardId } } : {})
      },
      include: {
        parent: true
      },
      orderBy: { name: 'asc' }
    });

    const targets = targetWards.map((w) => ({
      id: w.id,
      code: w.code,
      name: w.name,
      zoneCode: w.parent?.code || '',
      zoneName: w.parent?.name || '',
      active: w.active
    }));

    return res.status(200).json({
      canForward,
      targets
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /wards/:wardId/field-officers
 * Lookup ward field officers with current workload and presence.
 * Returns openFlagsCount (number only). Excludes deactivated users and revoked-device officers.
 */
export async function getFieldOfficers(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = req.user!.tenantId;
    const { wardId } = req.params;

    // Verify ward exists and belongs to tenant
    const ward = await prisma.orgNode.findFirst({
      where: {
        id: wardId,
        tenantId,
        type: 'WARD'
      }
    });

    if (!ward) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Ward not found',
        requestId: req.id
      });
    }

    // Query active field officer assignments in this ward
    // Exclude deactivated users (user.active: true) and inactive assignments
    const assignments = await prisma.userAssignment.findMany({
      where: {
        tenantId,
        orgNodeId: wardId,
        role: Role.FIELD_OFFICER,
        active: true,
        user: {
          active: true
        }
      },
      include: {
        user: {
          include: {
            devices: true
          }
        }
      }
    });

    // Exclude officers whose registered devices are all REVOKED
    const eligibleOfficers = assignments
      .map((a) => a.user)
      .filter((user) => {
        if (user.devices.length > 0) {
          const nonRevokedDevices = user.devices.filter((d) => d.status !== DeviceStatus.REVOKED);
          if (nonRevokedDevices.length === 0) {
            return false; // All devices revoked
          }
        }
        return true;
      });

    // Determine start of today in tenant timezone
    const tenantTz = 'Asia/Kolkata'; // Standard tenant timezone
    const startOfDayUtc = getStartOfTenantDay(tenantTz);

    // Compute workload metrics for each eligible officer
    const items = await Promise.all(
      eligibleOfficers.map(async (officer) => {
        // Active complaint assignments count
        const activeAssignmentsCount = await prisma.assignment.count({
          where: {
            tenantId,
            assignedToId: officer.id,
            active: true
          }
        });

        // Completed today count: RESOLVE actions submitted by officer today in tenant time zone
        const completedTodayCount = await prisma.complaintEvent.count({
          where: {
            tenantId,
            actorId: officer.id,
            action: { in: ['RESOLVE', 'SUBMIT_RESOLUTION'] },
            createdAt: { gte: startOfDayUtc }
          }
        });

        // Open integrity flags count: number only, no types, severity or evidence
        const openFlagsCount = await prisma.integrityFlag.count({
          where: {
            tenantId,
            subjectUserId: officer.id,
            status: FlagStatus.OPEN
          }
        });

        // Latest device lastSeenAt
        let lastSeenAt: string | null = null;
        if (officer.devices.length > 0) {
          const timestamps = officer.devices
            .map((d) => d.lastSeenAt?.getTime() || 0)
            .filter((t) => t > 0);
          if (timestamps.length > 0) {
            lastSeenAt = new Date(Math.max(...timestamps)).toISOString();
          }
        }

        return {
          id: officer.id,
          name: officer.name,
          phoneMasked: maskPhoneNumber(officer.phone),
          activeAssignmentsCount,
          completedTodayCount,
          openFlagsCount,
          lastSeenAt
        };
      })
    );

    return res.status(200).json(items);
  } catch (error) {
    next(error);
  }
}
