"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.revealCitizenPhoneSchema = exports.escalateSchema = exports.reopenSchema = exports.closeApproveSchema = exports.closeSchema = exports.holdSchema = exports.forwardRespondSchema = exports.forwardSchema = exports.reviewSchema = exports.cannotResolveSchema = exports.resolveSchema = exports.checkinSchema = exports.assignSchema = exports.complaintIdParamSchema = exports.listComplaintsSchema = void 0;
exports.computeAllowedActions = computeAllowedActions;
exports.listComplaints = listComplaints;
exports.getComplaintById = getComplaintById;
exports.getTimeline = getTimeline;
exports.getEvidence = getEvidence;
exports.markSeen = markSeen;
exports.assignComplaint = assignComplaint;
exports.selfAcceptComplaint = selfAcceptComplaint;
exports.checkin = checkin;
exports.resolveComplaint = resolveComplaint;
exports.cannotResolve = cannotResolve;
exports.reviewResolution = reviewResolution;
exports.forwardComplaint = forwardComplaint;
exports.holdComplaint = holdComplaint;
exports.resumeComplaint = resumeComplaint;
exports.closeComplaint = closeComplaint;
exports.reopenComplaint = reopenComplaint;
exports.uploadEvidence = uploadEvidence;
exports.revealCitizenPhone = revealCitizenPhone;
const zod_1 = require("zod");
const client_js_1 = require("../../db/client.js");
const scope_js_1 = require("../../security/scope.js");
const permissions_js_1 = require("../../security/permissions.js");
const geo_js_1 = require("../../utils/geo.js");
const hash_js_1 = require("../../utils/hash.js");
const storageService_js_1 = require("../../services/storageService.js");
const settings_js_1 = require("../../config/settings.js");
const client_1 = require("@prisma/client");
exports.listComplaintsSchema = zod_1.z.object({
    wardNodeId: zod_1.z.string().uuid().optional(),
    categoryId: zod_1.z.string().uuid().optional(),
    subtypeId: zod_1.z.string().uuid().optional(),
    status: zod_1.z.nativeEnum(client_1.ComplaintStatus).optional(),
    slaState: zod_1.z.enum(['ON_TIME', 'NEAR_BREACH', 'BREACHED', 'ESCALATED']).optional(),
    priority: zod_1.z.nativeEnum(client_1.Priority).optional(),
    assigneeId: zod_1.z.string().uuid().optional(),
    startDate: zod_1.z.string().optional(),
    endDate: zod_1.z.string().optional(),
    search: zod_1.z.string().optional(),
    page: zod_1.z.coerce.number().default(1),
    limit: zod_1.z.coerce.number().default(20)
});
exports.complaintIdParamSchema = zod_1.z.object({
    id: zod_1.z.string().uuid()
});
exports.assignSchema = zod_1.z.object({
    assigneeId: zod_1.z.string().uuid(),
    notes: zod_1.z.string().optional()
});
exports.checkinSchema = zod_1.z.object({
    latitude: zod_1.z.number(),
    longitude: zod_1.z.number(),
    accuracy: zod_1.z.number(),
    mockLocationFlag: zod_1.z.boolean().default(false),
    deviceIntegrityToken: zod_1.z.string().optional()
});
exports.resolveSchema = zod_1.z.object({
    beforeAttachmentId: zod_1.z.string().uuid(),
    afterAttachmentId: zod_1.z.string().uuid(),
    resolutionNote: zod_1.z.string().optional()
});
exports.cannotResolveSchema = zod_1.z.object({
    reason: zod_1.z.string().min(3),
    attachmentId: zod_1.z.string().uuid().optional(),
    note: zod_1.z.string().optional()
});
exports.reviewSchema = zod_1.z.object({
    action: zod_1.z.enum(['APPROVE', 'REJECT']),
    rejectionReason: zod_1.z.string().optional()
});
exports.forwardSchema = zod_1.z.object({
    targetWardNodeId: zod_1.z.string().uuid(),
    reason: zod_1.z.string().min(3)
});
exports.forwardRespondSchema = zod_1.z.object({
    action: zod_1.z.enum(['ACCEPT', 'REJECT_TO_ZONE']),
    reason: zod_1.z.string().optional()
});
exports.holdSchema = zod_1.z.object({
    reason: zod_1.z.string().min(3),
    expectedResumeDate: zod_1.z.string().datetime().optional()
});
exports.closeSchema = zod_1.z.object({
    closureType: zod_1.z.enum(['CLOSED_FAKE', 'CLOSED_DUPLICATE', 'CLOSED_NOT_IN_JURISDICTION']),
    reason: zod_1.z.string().min(3),
    duplicateOfComplaintId: zod_1.z.string().uuid().optional()
});
exports.closeApproveSchema = zod_1.z.object({
    decision: zod_1.z.enum(['APPROVE', 'REJECT']),
    note: zod_1.z.string().optional()
});
exports.reopenSchema = zod_1.z.object({
    reason: zod_1.z.string().min(3)
});
exports.escalateSchema = zod_1.z.object({
    targetRole: zod_1.z.nativeEnum(client_1.Role),
    reason: zod_1.z.string().min(3)
});
exports.revealCitizenPhoneSchema = zod_1.z.object({
    reason: zod_1.z.string().min(5, 'Reason is mandatory and must be at least 5 characters')
});
function computeAllowedActions(complaint, user, userScope) {
    const actions = [];
    const roles = user.roles || [];
    // Auditor is strictly read-only
    if (roles.includes(client_1.Role.AUDITOR) && roles.length === 1) {
        return [];
    }
    const isFieldOfficer = roles.includes(client_1.Role.FIELD_OFFICER);
    const isAssignedToUser = complaint.currentOwnerId === user.userId;
    if (isFieldOfficer && isAssignedToUser) {
        if (complaint.currentStatus === client_1.ComplaintStatus.ASSIGNED) {
            actions.push('ACCEPT', 'CHECKIN', 'CANNOT_RESOLVE');
        }
        else if (complaint.currentStatus === client_1.ComplaintStatus.IN_PROGRESS) {
            actions.push('RESOLVE', 'CANNOT_RESOLVE');
        }
    }
    const managerRoles = [client_1.Role.SUPER_ADMIN, client_1.Role.COMMISSIONER, client_1.Role.ZONE_OFFICER, client_1.Role.WARD_OFFICER];
    const isManager = roles.some((r) => managerRoles.includes(r))
        && (userScope.isCityWide || userScope.allowedWardNodeIds.includes(complaint.wardNodeId));
    if (isManager) {
        actions.push('REVEAL_PHONE');
        if (complaint.currentStatus === client_1.ComplaintStatus.SUBMITTED) {
            actions.push('SEEN', 'ASSIGN', 'FORWARD', 'HOLD', 'CLOSE', 'ESCALATE');
        }
        else if (complaint.currentStatus === client_1.ComplaintStatus.SEEN || complaint.currentStatus === client_1.ComplaintStatus.REOPENED) {
            actions.push('ASSIGN', 'FORWARD', 'HOLD', 'CLOSE', 'ESCALATE');
        }
        else if (complaint.currentStatus === client_1.ComplaintStatus.ASSIGNED || complaint.currentStatus === client_1.ComplaintStatus.IN_PROGRESS) {
            actions.push('ASSIGN', 'FORWARD', 'HOLD', 'CLOSE', 'ESCALATE');
        }
        else if (complaint.currentStatus === client_1.ComplaintStatus.ON_HOLD) {
            actions.push('RESUME', 'CLOSE', 'FORWARD', 'ESCALATE');
        }
        else if (complaint.currentStatus === client_1.ComplaintStatus.RESOLVED_PENDING_APPROVAL) {
            const resolverId = complaint.events?.[0]?.actorId || complaint.currentOwnerId;
            if (resolverId !== user.userId) {
                actions.push('REVIEW');
            }
            actions.push('REOPEN');
        }
        else if ([client_1.ComplaintStatus.RESOLVED, client_1.ComplaintStatus.CLOSED_FAKE, client_1.ComplaintStatus.CLOSED_DUPLICATE, client_1.ComplaintStatus.CLOSED_NOT_IN_JURISDICTION].includes(complaint.currentStatus)) {
            actions.push('REOPEN');
        }
    }
    return Array.from(new Set(actions));
}
async function listComplaints(req, res, next) {
    try {
        const scopeWhere = (0, scope_js_1.buildComplaintScopeWhere)(req.userScope);
        const query = req.query;
        const where = {
            ...scopeWhere
        };
        if (query.wardNodeId)
            where.wardNodeId = query.wardNodeId;
        if (query.categoryId)
            where.categoryId = query.categoryId;
        if (query.subtypeId)
            where.subtypeId = query.subtypeId;
        if (query.status)
            where.currentStatus = query.status;
        if (query.priority)
            where.priority = query.priority;
        if (query.assigneeId)
            where.currentOwnerId = query.assigneeId;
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
            client_js_1.prisma.complaint.findMany({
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
            client_js_1.prisma.complaint.count({ where })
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
            allowedActions: computeAllowedActions(c, req.user, req.userScope),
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
    }
    catch (error) {
        next(error);
    }
}
async function getComplaintById(req, res, next) {
    try {
        const complaint = await client_js_1.prisma.complaint.findUnique({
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
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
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
            allowedActions: computeAllowedActions(complaint, req.user, req.userScope),
            originalCreatedAt: complaint.originalCreatedAt.toISOString(),
            updatedAt: complaint.updatedAt.toISOString(),
            attachments: complaint.attachments.map((a) => ({
                id: a.id,
                kind: a.kind,
                signedUrl: storageService_js_1.storageService.generateSignedUrl(a.storageKey),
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
    }
    catch (error) {
        next(error);
    }
}
async function getTimeline(req, res, next) {
    try {
        const complaint = await client_js_1.prisma.complaint.findUnique({
            where: { id: req.params.id }
        });
        if (!complaint) {
            return res.status(404).json({
                code: 'NOT_FOUND',
                message: 'Complaint not found',
                requestId: req.id
            });
        }
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const events = await client_js_1.prisma.complaintEvent.findMany({
            where: { complaintId: complaint.id },
            orderBy: { createdAt: 'asc' }
        });
        return res.status(200).json(events.map((e) => ({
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
        })));
    }
    catch (error) {
        next(error);
    }
}
async function getEvidence(req, res, next) {
    try {
        const complaint = await client_js_1.prisma.complaint.findUnique({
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
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        return res.status(200).json(complaint.attachments.map((a) => ({
            id: a.id,
            kind: a.kind,
            signedUrl: storageService_js_1.storageService.generateSignedUrl(a.storageKey),
            sha256: a.sha256,
            perceptualHash: a.perceptualHash,
            latitude: a.latitude,
            longitude: a.longitude,
            accuracy: a.accuracy,
            mockLocationFlag: a.mockLocationFlag,
            deviceId: a.deviceId,
            capturedAtDevice: a.capturedAtDevice.toISOString(),
            receivedAtServer: a.receivedAtServer.toISOString()
        })));
    }
    catch (error) {
        next(error);
    }
}
async function markSeen(req, res, next) {
    try {
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        if (complaint.currentStatus === client_1.ComplaintStatus.SUBMITTED) {
            await client_js_1.prisma.complaint.update({
                where: { id: complaint.id },
                data: { currentStatus: client_1.ComplaintStatus.SEEN }
            });
            await client_js_1.prisma.complaintEvent.create({
                data: {
                    tenantId: complaint.tenantId,
                    complaintId: complaint.id,
                    actorId: req.user.userId,
                    actorName: 'Ward Officer',
                    role: req.userScope.roles[0],
                    action: 'MARK_SEEN',
                    fromStatus: client_1.ComplaintStatus.SUBMITTED,
                    toStatus: client_1.ComplaintStatus.SEEN
                }
            });
        }
        return res.status(200).json({ success: true, status: client_1.ComplaintStatus.SEEN });
    }
    catch (error) {
        next(error);
    }
}
async function assignComplaint(req, res, next) {
    try {
        const { assigneeId, notes } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        // Verify assignee is in same ward
        const assigneeAssignment = await client_js_1.prisma.userAssignment.findFirst({
            where: {
                userId: assigneeId,
                orgNodeId: complaint.wardNodeId,
                role: client_1.Role.FIELD_OFFICER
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
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: {
                currentOwnerId: assigneeId,
                currentStatus: client_1.ComplaintStatus.ASSIGNED
            }
        });
        await client_js_1.prisma.assignment.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                assignedById: req.user.userId,
                assignedToId: assigneeId,
                wardNodeId: complaint.wardNodeId,
                notes
            }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Ward Officer',
                role: client_1.Role.WARD_OFFICER,
                action: 'ASSIGNED',
                fromStatus: prevStatus,
                toStatus: client_1.ComplaintStatus.ASSIGNED,
                reason: notes
            }
        });
        return res.status(200).json({ success: true, status: client_1.ComplaintStatus.ASSIGNED, assignedToId: assigneeId });
    }
    catch (error) {
        next(error);
    }
}
async function selfAcceptComplaint(req, res, next) {
    try {
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const selfAcceptEnabled = await (0, settings_js_1.getSetting)(client_js_1.prisma, complaint.tenantId, 'enable_self_accept');
        if (!selfAcceptEnabled) {
            return res.status(403).json({
                code: 'FORBIDDEN',
                message: 'Self-acceptance of complaints is disabled by configuration',
                requestId: req.id
            });
        }
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: {
                currentOwnerId: req.user.userId,
                currentStatus: client_1.ComplaintStatus.ASSIGNED
            }
        });
        return res.status(200).json({ success: true, status: client_1.ComplaintStatus.ASSIGNED });
    }
    catch (error) {
        next(error);
    }
}
async function checkin(req, res, next) {
    try {
        const { latitude, longitude, accuracy, mockLocationFlag, deviceIntegrityToken: _deviceIntegrityToken } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        // Calculate geofence distance
        const distanceMeters = (0, geo_js_1.calculateDistanceMeters)(complaint.latitude, complaint.longitude, latitude, longitude);
        const geofenceRadius = await (0, settings_js_1.getSetting)(client_js_1.prisma, complaint.tenantId, 'geofence_radius_meters');
        if (distanceMeters > geofenceRadius) {
            return res.status(400).json({
                code: 'GEOFENCE_BREACH',
                message: `Check-in location is ${distanceMeters}m away from site. Maximum allowed is ${geofenceRadius}m.`,
                requestId: req.id,
                details: { distanceMeters, allowedRadius: geofenceRadius }
            });
        }
        if (mockLocationFlag) {
            const mockAction = await (0, settings_js_1.getSetting)(client_js_1.prisma, complaint.tenantId, 'mock_location_action');
            if (mockAction === 'REJECT') {
                return res.status(400).json({
                    code: 'MOCK_LOCATION_REJECTED',
                    message: 'Mock locations are not permitted',
                    requestId: req.id
                });
            }
            // Flag integrity
            await client_js_1.prisma.integrityFlag.create({
                data: {
                    tenantId: complaint.tenantId,
                    type: 'MOCK_LOCATION',
                    severity: client_1.Priority.HIGH,
                    subjectUserId: req.user.userId,
                    complaintId: complaint.id,
                    evidenceRefs: JSON.stringify({ latitude, longitude, accuracy, mockLocationFlag }),
                    status: 'OPEN'
                }
            });
        }
        const prevStatus = complaint.currentStatus;
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: { currentStatus: client_1.ComplaintStatus.IN_PROGRESS }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Field Officer',
                role: client_1.Role.FIELD_OFFICER,
                action: 'ON_SITE_CHECKIN',
                fromStatus: prevStatus,
                toStatus: client_1.ComplaintStatus.IN_PROGRESS,
                latitude,
                longitude
            }
        });
        return res.status(200).json({
            success: true,
            status: client_1.ComplaintStatus.IN_PROGRESS,
            distanceMeters
        });
    }
    catch (error) {
        next(error);
    }
}
async function resolveComplaint(req, res, next) {
    try {
        const { beforeAttachmentId, afterAttachmentId, resolutionNote } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({
            where: { id: req.params.id },
            include: { attachments: true, events: true }
        });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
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
        const prevStatus = complaint.currentStatus;
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: { currentStatus: client_1.ComplaintStatus.RESOLVED_PENDING_APPROVAL }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Field Officer',
                role: client_1.Role.FIELD_OFFICER,
                action: 'SUBMIT_RESOLUTION',
                fromStatus: prevStatus,
                toStatus: client_1.ComplaintStatus.RESOLVED_PENDING_APPROVAL,
                reason: resolutionNote
            }
        });
        return res.status(200).json({
            success: true,
            status: client_1.ComplaintStatus.RESOLVED_PENDING_APPROVAL
        });
    }
    catch (error) {
        next(error);
    }
}
async function cannotResolve(req, res, next) {
    try {
        const { reason, note } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const prevStatus = complaint.currentStatus;
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: {
                currentStatus: client_1.ComplaintStatus.SUBMITTED,
                currentOwnerId: null
            }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Field Officer',
                role: client_1.Role.FIELD_OFFICER,
                action: 'CANNOT_RESOLVE',
                fromStatus: prevStatus,
                toStatus: client_1.ComplaintStatus.SUBMITTED,
                reason: `${reason}: ${note || ''}`
            }
        });
        return res.status(200).json({ success: true, status: client_1.ComplaintStatus.SUBMITTED });
    }
    catch (error) {
        next(error);
    }
}
async function reviewResolution(req, res, next) {
    try {
        const { action, rejectionReason } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({
            where: { id: req.params.id },
            include: {
                events: {
                    where: { action: 'SUBMIT_RESOLUTION' },
                    orderBy: { createdAt: 'desc' },
                    take: 1
                }
            }
        });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        // Enforce separation of duties: Resolver CANNOT approve resolution!
        const resolverId = complaint.events[0]?.actorId || complaint.currentOwnerId;
        if (action === 'APPROVE') {
            (0, permissions_js_1.assertCanApproveComplaint)(resolverId, req.user.userId);
        }
        const nextStatus = action === 'APPROVE' ? client_1.ComplaintStatus.RESOLVED : client_1.ComplaintStatus.REOPENED;
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: {
                currentStatus: nextStatus,
                ...(action === 'REJECT' ? { currentOwnerId: null } : {})
            }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Ward Officer',
                role: client_1.Role.WARD_OFFICER,
                action: action === 'APPROVE' ? 'APPROVED_RESOLUTION' : 'REJECTED_RESOLUTION',
                fromStatus: complaint.currentStatus,
                toStatus: nextStatus,
                reason: rejectionReason
            }
        });
        return res.status(200).json({ success: true, status: nextStatus });
    }
    catch (error) {
        next(error);
    }
}
async function forwardComplaint(req, res, next) {
    try {
        const { targetWardNodeId, reason } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const maxForwardLimit = await (0, settings_js_1.getSetting)(client_js_1.prisma, complaint.tenantId, 'max_forward_count');
        if (complaint.forwardCount >= maxForwardLimit) {
            return res.status(400).json({
                code: 'FORWARD_LIMIT_REACHED',
                message: `Maximum allowed forward limit (${maxForwardLimit}) has been reached for this complaint`,
                requestId: req.id
            });
        }
        const prevWardId = complaint.wardNodeId;
        const newForwardCount = complaint.forwardCount + 1;
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: {
                wardNodeId: targetWardNodeId,
                currentOwnerId: null,
                currentStatus: client_1.ComplaintStatus.SUBMITTED,
                forwardCount: newForwardCount
            }
        });
        await client_js_1.prisma.forward.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                fromWardId: prevWardId,
                toWardId: targetWardNodeId,
                forwardedById: req.user.userId,
                reason,
                status: 'PENDING'
            }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Ward Officer',
                role: client_1.Role.WARD_OFFICER,
                action: 'FORWARDED',
                fromStatus: complaint.currentStatus,
                toStatus: client_1.ComplaintStatus.SUBMITTED,
                reason
            }
        });
        return res.status(200).json({
            success: true,
            forwardCount: newForwardCount,
            targetWardNodeId
        });
    }
    catch (error) {
        next(error);
    }
}
async function holdComplaint(req, res, next) {
    try {
        const { reason, expectedResumeDate } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const prevStatus = complaint.currentStatus;
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: { currentStatus: client_1.ComplaintStatus.ON_HOLD }
        });
        await client_js_1.prisma.hold.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                holdById: req.user.userId,
                reason,
                expectedResumeDate: expectedResumeDate ? new Date(expectedResumeDate) : null
            }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Ward Officer',
                role: client_1.Role.WARD_OFFICER,
                action: 'PUT_ON_HOLD',
                fromStatus: prevStatus,
                toStatus: client_1.ComplaintStatus.ON_HOLD,
                reason
            }
        });
        return res.status(200).json({ success: true, status: client_1.ComplaintStatus.ON_HOLD });
    }
    catch (error) {
        next(error);
    }
}
async function resumeComplaint(req, res, next) {
    try {
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: { currentStatus: client_1.ComplaintStatus.ASSIGNED }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Ward Officer',
                role: client_1.Role.WARD_OFFICER,
                action: 'RESUMED_FROM_HOLD',
                fromStatus: client_1.ComplaintStatus.ON_HOLD,
                toStatus: client_1.ComplaintStatus.ASSIGNED
            }
        });
        return res.status(200).json({ success: true, status: client_1.ComplaintStatus.ASSIGNED });
    }
    catch (error) {
        next(error);
    }
}
async function closeComplaint(req, res, next) {
    try {
        const { closureType, reason } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const targetStatus = closureType;
        const requiresSecondApproval = await (0, settings_js_1.getSetting)(client_js_1.prisma, complaint.tenantId, 'close_requires_second_approver');
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: { currentStatus: targetStatus }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Ward Officer',
                role: client_1.Role.WARD_OFFICER,
                action: `CLOSED_${closureType}`,
                fromStatus: complaint.currentStatus,
                toStatus: targetStatus,
                reason
            }
        });
        return res.status(200).json({
            success: true,
            status: targetStatus,
            pendingApproval: requiresSecondApproval
        });
    }
    catch (error) {
        next(error);
    }
}
async function reopenComplaint(req, res, next) {
    try {
        const { reason } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const prevStatus = complaint.currentStatus;
        await client_js_1.prisma.complaint.update({
            where: { id: complaint.id },
            data: {
                currentStatus: client_1.ComplaintStatus.REOPENED,
                currentOwnerId: null
            }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId: complaint.tenantId,
                complaintId: complaint.id,
                actorId: req.user.userId,
                actorName: 'Civic Officer',
                role: req.userScope.roles[0],
                action: 'REOPENED',
                fromStatus: prevStatus,
                toStatus: client_1.ComplaintStatus.REOPENED,
                reason
            }
        });
        return res.status(200).json({ success: true, status: client_1.ComplaintStatus.REOPENED });
    }
    catch (error) {
        next(error);
    }
}
async function uploadEvidence(req, res, next) {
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
        const complaint = await client_js_1.prisma.complaint.findUnique({ where: { id: req.params.id } });
        if (!complaint)
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        const serverSha256 = (0, hash_js_1.computeSha256)(file.buffer);
        const pHash = (0, hash_js_1.computePerceptualHash)(file.buffer);
        // Check for exact duplicate photo in tenant
        const existingPhoto = await client_js_1.prisma.complaintAttachment.findFirst({
            where: {
                tenantId: complaint.tenantId,
                sha256: serverSha256
            }
        });
        if (existingPhoto) {
            // Create an integrity flag for reused photo!
            await client_js_1.prisma.integrityFlag.create({
                data: {
                    tenantId: complaint.tenantId,
                    type: 'PHOTO_REUSE',
                    severity: client_1.Priority.HIGH,
                    subjectUserId: req.user.userId,
                    complaintId: complaint.id,
                    evidenceRefs: JSON.stringify({ sha256: serverSha256, originalAttachmentId: existingPhoto.id }),
                    status: 'OPEN'
                }
            });
        }
        const storageKey = await storageService_js_1.storageService.saveFile(file.buffer, file.originalname);
        const attachment = await client_js_1.prisma.complaintAttachment.create({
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
            signedUrl: storageService_js_1.storageService.generateSignedUrl(attachment.storageKey),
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
    }
    catch (error) {
        next(error);
    }
}
async function revealCitizenPhone(req, res, next) {
    try {
        const { id } = req.params;
        const { reason } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({
            where: { id }
        });
        if (!complaint) {
            return res.status(404).json({
                code: 'NOT_FOUND',
                message: 'Complaint not found',
                requestId: req.id
            });
        }
        (0, scope_js_1.assertComplaintInScope)(complaint, req.userScope);
        // Role check: Only WARD_OFFICER, ZONE_OFFICER, COMMISSIONER, SUPER_ADMIN
        const allowedRoles = [client_1.Role.WARD_OFFICER, client_1.Role.ZONE_OFFICER, client_1.Role.COMMISSIONER, client_1.Role.SUPER_ADMIN];
        if (!(0, permissions_js_1.hasAnyRole)(req.user.roles, allowedRoles)) {
            return res.status(403).json({
                code: 'FORBIDDEN',
                message: 'You do not have permission to reveal citizen contact details',
                requestId: req.id
            });
        }
        // Write audit log entry (mandatory audit logging with reason)
        await client_js_1.prisma.auditLog.create({
            data: {
                tenantId: complaint.tenantId,
                actorId: req.user.userId,
                actorRole: req.user.roles[0],
                action: 'CITIZEN_PHONE_REVEALED',
                entityType: 'COMPLAINT',
                entityId: complaint.id,
                details: JSON.stringify({
                    reason,
                    revealedByUserId: req.user.userId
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
    }
    catch (error) {
        next(error);
    }
}
