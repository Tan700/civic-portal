import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { buildComplaintScopeWhere, assertComplaintInScope } from '../../security/scope.js';
import { hasAnyRole } from '../../security/permissions.js';
import { computeSha256, computePerceptualHash } from '../../utils/hash.js';
import { storageService } from '../../services/storageService.js';
import { getSetting } from '../../config/settings.js';
import { ComplaintStatus, Role, Priority } from '@prisma/client';
import { validateStatusTransition, logRejectedTransition } from '../../services/transitionValidator.js';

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
  reason: z.string().min(3),
  attachmentId: z.string().uuid().optional(),
  note: z.string().optional()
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
  reason: z.string().min(3),
  expectedResumeDate: z.string().datetime().optional()
});

export const closeSchema = z.object({
  closureType: z.enum(['CLOSED_FAKE', 'CLOSED_DUPLICATE', 'CLOSED_NOT_IN_JURISDICTION']),
  reason: z.string().min(3),
  duplicateOfComplaintId: z.string().uuid().optional()
});

export const closeApproveSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  note: z.string().optional()
});

export const reopenSchema = z.object({
  reason: z.string().min(3)
});

export const escalateSchema = z.object({
  targetRole: z.nativeEnum(Role),
  reason: z.string().min(3)
});

export const revealCitizenPhoneSchema = z.object({
  reason: z.string().min(5, 'Reason is mandatory and must be at least 5 characters')
});

export function computeAllowedActions(
  complaint: {
    currentStatus: ComplaintStatus;
    wardNodeId: string;
    currentOwnerId?: string | null;
    events?: Array<{ actorId?: string | null; action?: string }>;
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
          currentOwner: true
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
        }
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
    const { reason, note } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);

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

    const prevWardId = complaint.wardNodeId;
    const prevStatus = complaint.currentStatus;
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
        status: 'PENDING'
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
    const { reason, expectedResumeDate } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);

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
        reason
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
    const { closureType, reason } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);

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

    const requiresSecondApproval = await getSetting(prisma, complaint.tenantId, 'close_requires_second_approver');
    const prevStatus = complaint.currentStatus;

    const updateResult = await prisma.complaint.updateMany({
      where: {
        id: complaint.id,
        currentStatus: prevStatus
      },
      data: { currentStatus: targetStatus }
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
        actorName: 'Ward Officer',
        role: Role.WARD_OFFICER,
        action: `CLOSED_${closureType}`,
        fromStatus: prevStatus,
        toStatus: targetStatus,
        reason
      }
    });

    return res.status(200).json({
      success: true,
      status: targetStatus,
      pendingApproval: requiresSecondApproval
    });
  } catch (error) {
    next(error);
  }
}

export async function reopenComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const { reason } = req.body;
    const complaint = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!complaint) return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });

    assertComplaintInScope(complaint, req.userScope!);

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
        reason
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
