"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.citizenConfirmationSchema = exports.messageStatusSchema = exports.botComplaintSchema = void 0;
exports.createBotComplaint = createBotComplaint;
exports.recordMessageStatus = recordMessageStatus;
exports.recordCitizenConfirmation = recordCitizenConfirmation;
const zod_1 = require("zod");
const client_js_1 = require("../../db/client.js");
const logger_js_1 = require("../../utils/logger.js");
const settings_js_1 = require("../../config/settings.js");
const geo_js_1 = require("../../utils/geo.js");
const client_1 = require("@prisma/client");
const env_js_1 = require("../../config/env.js");
exports.botComplaintSchema = zod_1.z.object({
    citizenPhone: zod_1.z.string().min(10),
    citizenReference: zod_1.z.string().optional(),
    categoryCode: zod_1.z.string().min(2),
    subtypeCode: zod_1.z.string().min(2),
    description: zod_1.z.string().min(5),
    addressText: zod_1.z.string().min(3),
    landmark: zod_1.z.string().optional(),
    latitude: zod_1.z.number(),
    longitude: zod_1.z.number(),
    accuracy: zod_1.z.number().optional(),
    wardNodeId: zod_1.z.string().uuid(),
    citizenPhotoUrl: zod_1.z.string().url().optional()
});
exports.messageStatusSchema = zod_1.z.object({
    whatsappMessageId: zod_1.z.string(),
    status: zod_1.z.enum(['SENT', 'DELIVERED', 'READ', 'FAILED']),
    timestamp: zod_1.z.string().datetime().optional()
});
exports.citizenConfirmationSchema = zod_1.z.object({
    complaintId: zod_1.z.string().uuid(),
    fixed: zod_1.z.boolean(),
    comment: zod_1.z.string().optional()
});
async function createBotComplaint(req, res, next) {
    try {
        const data = req.body;
        const tenantId = req.headers['x-tenant-id'] || env_js_1.env.DEFAULT_TENANT_ID;
        const [category, subtype, ward] = await Promise.all([
            client_js_1.prisma.category.findFirst({ where: { tenantId, code: data.categoryCode } }),
            client_js_1.prisma.subtype.findFirst({ where: { tenantId, code: data.subtypeCode } }),
            client_js_1.prisma.orgNode.findFirst({ where: { tenantId, id: data.wardNodeId } })
        ]);
        if (!category || !subtype || !ward) {
            return res.status(400).json({
                code: 'INVALID_METADATA',
                message: 'Category, subtype, or ward not found in system',
                requestId: req.id
            });
        }
        const complaintCount = await client_js_1.prisma.complaint.count({ where: { tenantId } });
        const complaintNumber = `CMP-${new Date().getFullYear()}-${String(complaintCount + 1).padStart(4, '0')}`;
        const citizenRef = data.citizenReference || `CIT-${Date.now().toString().slice(-6)}`;
        // Check for nearby duplicate complaint within duplicate radius & window
        const dupRadius = await (0, settings_js_1.getSetting)(client_js_1.prisma, tenantId, 'duplicate_complaint_radius_meters');
        const dupHours = await (0, settings_js_1.getSetting)(client_js_1.prisma, tenantId, 'duplicate_complaint_window_hours');
        const windowStart = new Date(Date.now() - dupHours * 3600 * 1000);
        const existingComplaints = await client_js_1.prisma.complaint.findMany({
            where: {
                tenantId,
                subtypeId: subtype.id,
                createdAt: { gte: windowStart },
                currentStatus: { notIn: ['CLOSED_FAKE', 'CLOSED_DUPLICATE', 'RESOLVED'] }
            }
        });
        let duplicateOf = null;
        for (const ec of existingComplaints) {
            const dist = (0, geo_js_1.calculateDistanceMeters)(ec.latitude, ec.longitude, data.latitude, data.longitude);
            if (dist <= dupRadius) {
                duplicateOf = ec.id;
                break;
            }
        }
        const complaint = await client_js_1.prisma.complaint.create({
            data: {
                tenantId,
                number: complaintNumber,
                citizenReference: citizenRef,
                citizenPhoneMasked: (0, logger_js_1.maskPhoneNumber)(data.citizenPhone),
                citizenPhoneEncrypted: `enc_${data.citizenPhone}`,
                categoryId: category.id,
                subtypeId: subtype.id,
                departmentId: subtype.departmentId,
                wardNodeId: ward.id,
                description: data.description,
                addressText: data.addressText,
                landmark: data.landmark,
                latitude: data.latitude,
                longitude: data.longitude,
                accuracy: data.accuracy,
                currentStatus: duplicateOf ? client_1.ComplaintStatus.CLOSED_DUPLICATE : client_1.ComplaintStatus.SUBMITTED,
                priority: subtype.priority,
                source: 'WHATSAPP_BOT'
            }
        });
        await client_js_1.prisma.complaintEvent.create({
            data: {
                tenantId,
                complaintId: complaint.id,
                actorName: 'Resident via WhatsApp Bot',
                role: 'FIELD_OFFICER', // Virtual actor
                action: 'SUBMITTED',
                toStatus: complaint.currentStatus,
                reason: duplicateOf ? `Auto-linked duplicate of complaint ${duplicateOf}` : undefined
            }
        });
        return res.status(201).json({
            id: complaint.id,
            number: complaint.number,
            status: complaint.currentStatus
        });
    }
    catch (error) {
        next(error);
    }
}
async function recordMessageStatus(req, res, next) {
    try {
        const { whatsappMessageId: _whatsappMessageId, status, timestamp: _timestamp } = req.body;
        return res.status(200).json({ success: true, status });
    }
    catch (error) {
        next(error);
    }
}
async function recordCitizenConfirmation(req, res, next) {
    try {
        const { complaintId, fixed, comment } = req.body;
        const complaint = await client_js_1.prisma.complaint.findUnique({
            where: { id: complaintId },
            include: {
                events: {
                    where: { action: 'SUBMIT_RESOLUTION' },
                    orderBy: { createdAt: 'desc' },
                    take: 1
                }
            }
        });
        if (!complaint) {
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
        }
        if (!fixed) {
            // Reopen complaint and create an integrity flag against resolver's record
            await client_js_1.prisma.complaint.update({
                where: { id: complaint.id },
                data: {
                    currentStatus: client_1.ComplaintStatus.REOPENED,
                    currentOwnerId: null
                }
            });
            const resolverId = complaint.events[0]?.actorId || complaint.currentOwnerId;
            await client_js_1.prisma.integrityFlag.create({
                data: {
                    tenantId: complaint.tenantId,
                    type: 'CITIZEN_REJECTED_RESOLUTION',
                    severity: client_1.Priority.HIGH,
                    subjectUserId: resolverId,
                    complaintId: complaint.id,
                    evidenceRefs: JSON.stringify({ comment, feedback: 'NOT_FIXED' }),
                    status: 'OPEN'
                }
            });
            await client_js_1.prisma.complaintEvent.create({
                data: {
                    tenantId: complaint.tenantId,
                    complaintId: complaint.id,
                    actorName: 'Citizen via Bot',
                    role: 'FIELD_OFFICER',
                    action: 'CITIZEN_FEEDBACK_REOPENED',
                    fromStatus: complaint.currentStatus,
                    toStatus: client_1.ComplaintStatus.REOPENED,
                    reason: comment || 'Citizen reported issue is NOT fixed'
                }
            });
            return res.status(200).json({ success: true, reopened: true });
        }
        return res.status(200).json({ success: true, reopened: false });
    }
    catch (error) {
        next(error);
    }
}
