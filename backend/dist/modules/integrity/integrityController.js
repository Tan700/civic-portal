"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditResultSchema = exports.resolveFlagSchema = void 0;
exports.listFlags = listFlags;
exports.getFlagById = getFlagById;
exports.resolveFlag = resolveFlag;
exports.listAudits = listAudits;
exports.recordAuditResult = recordAuditResult;
const zod_1 = require("zod");
const client_js_1 = require("../../db/client.js");
exports.resolveFlagSchema = zod_1.z.object({
    status: zod_1.z.enum(['CONFIRMED', 'DISMISSED', 'AUDIT_REQUESTED']),
    note: zod_1.z.string().min(3)
});
exports.auditResultSchema = zod_1.z.object({
    result: zod_1.z.enum(['PASS', 'FAIL']),
    notes: zod_1.z.string().min(3),
    auditPhotoKey: zod_1.z.string().optional()
});
async function listFlags(req, res, next) {
    try {
        const flags = await client_js_1.prisma.integrityFlag.findMany({
            where: { tenantId: req.userScope.tenantId },
            include: {
                subjectUser: true,
                complaint: true
            },
            orderBy: { createdAt: 'desc' }
        });
        return res.status(200).json(flags.map((f) => ({
            id: f.id,
            tenantId: f.tenantId,
            type: f.type,
            severity: f.severity,
            subjectUserId: f.subjectUserId,
            subjectUserName: f.subjectUser?.name || null,
            complaintId: f.complaintId,
            complaintNumber: f.complaint?.number || null,
            evidenceRefs: JSON.parse(f.evidenceRefs || '{}'),
            status: f.status,
            reviewerName: null,
            resolutionNote: f.resolutionNote,
            resolvedAt: f.resolvedAt?.toISOString() || null,
            createdAt: f.createdAt.toISOString()
        })));
    }
    catch (error) {
        next(error);
    }
}
async function getFlagById(req, res, next) {
    try {
        const flag = await client_js_1.prisma.integrityFlag.findUnique({
            where: { id: req.params.id },
            include: {
                subjectUser: true,
                complaint: true
            }
        });
        if (!flag) {
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Flag not found', requestId: req.id });
        }
        return res.status(200).json({
            id: flag.id,
            tenantId: flag.tenantId,
            type: flag.type,
            severity: flag.severity,
            subjectUserId: flag.subjectUserId,
            subjectUserName: flag.subjectUser?.name || null,
            complaintId: flag.complaintId,
            complaintNumber: flag.complaint?.number || null,
            evidenceRefs: JSON.parse(flag.evidenceRefs || '{}'),
            status: flag.status,
            reviewerName: null,
            resolutionNote: flag.resolutionNote,
            resolvedAt: flag.resolvedAt?.toISOString() || null,
            createdAt: flag.createdAt.toISOString()
        });
    }
    catch (error) {
        next(error);
    }
}
async function resolveFlag(req, res, next) {
    try {
        const { status, note } = req.body;
        await client_js_1.prisma.integrityFlag.update({
            where: { id: req.params.id },
            data: {
                status,
                resolutionNote: note,
                resolvedAt: new Date()
            }
        });
        return res.status(200).json({ success: true });
    }
    catch (error) {
        next(error);
    }
}
async function listAudits(req, res, next) {
    try {
        const audits = await client_js_1.prisma.audit.findMany({
            where: { tenantId: req.userScope.tenantId },
            include: {
                complaint: true,
                auditor: true
            }
        });
        return res.status(200).json(audits.map((a) => ({
            id: a.id,
            complaintId: a.complaintId,
            complaintNumber: a.complaint.number,
            auditorId: a.auditorId,
            auditorName: a.auditor?.name || null,
            sampleReason: a.sampleReason,
            status: a.status,
            result: a.result,
            findingNotes: a.findingNotes,
            auditPhotoSignedUrl: null,
            dueDate: a.dueDate.toISOString(),
            completedAt: a.completedAt?.toISOString() || null
        })));
    }
    catch (error) {
        next(error);
    }
}
async function recordAuditResult(req, res, next) {
    try {
        const { result, notes, auditPhotoKey } = req.body;
        await client_js_1.prisma.audit.update({
            where: { id: req.params.id },
            data: {
                result,
                findingNotes: notes,
                auditPhotoKey,
                status: 'COMPLETED',
                completedAt: new Date()
            }
        });
        return res.status(200).json({ success: true });
    }
    catch (error) {
        next(error);
    }
}
