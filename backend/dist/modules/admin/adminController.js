"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.approveChangeRequestSchema = exports.createSettingChangeRequestSchema = exports.createSubtypeSchema = exports.createCategorySchema = exports.createAssignmentSchema = exports.createUserSchema = exports.createOrgNodeSchema = void 0;
exports.getOrgNodes = getOrgNodes;
exports.createOrgNode = createOrgNode;
exports.getUsers = getUsers;
exports.createUser = createUser;
exports.getAssignments = getAssignments;
exports.createAssignment = createAssignment;
exports.getCategories = getCategories;
exports.createCategory = createCategory;
exports.getSubtypes = getSubtypes;
exports.createSubtype = createSubtype;
exports.getSettings = getSettings;
exports.createSettingChangeRequest = createSettingChangeRequest;
exports.approveSettingChangeRequest = approveSettingChangeRequest;
exports.getDevices = getDevices;
exports.approveDevice = approveDevice;
exports.revokeDevice = revokeDevice;
const zod_1 = require("zod");
const client_js_1 = require("../../db/client.js");
const settings_js_1 = require("../../config/settings.js");
const client_1 = require("@prisma/client");
exports.createOrgNodeSchema = zod_1.z.object({
    code: zod_1.z.string().min(2),
    name: zod_1.z.string().min(2),
    type: zod_1.z.string(),
    parentId: zod_1.z.string().uuid().optional()
});
exports.createUserSchema = zod_1.z.object({
    phone: zod_1.z.string().min(10),
    name: zod_1.z.string().min(2),
    email: zod_1.z.string().email().optional(),
    language: zod_1.z.enum(['en', 'mr']).default('en')
});
exports.createAssignmentSchema = zod_1.z.object({
    userId: zod_1.z.string().uuid(),
    role: zod_1.z.nativeEnum(client_1.Role),
    orgNodeId: zod_1.z.string().uuid(),
    departmentId: zod_1.z.string().uuid().optional()
});
exports.createCategorySchema = zod_1.z.object({
    code: zod_1.z.string().min(2),
    nameEn: zod_1.z.string().min(2),
    nameMr: zod_1.z.string().min(2)
});
exports.createSubtypeSchema = zod_1.z.object({
    categoryId: zod_1.z.string().uuid(),
    departmentId: zod_1.z.string().uuid(),
    code: zod_1.z.string().min(2),
    nameEn: zod_1.z.string().min(2),
    nameMr: zod_1.z.string().min(2),
    priority: zod_1.z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
});
exports.createSettingChangeRequestSchema = zod_1.z.object({
    key: zod_1.z.string().min(2),
    proposedValue: zod_1.z.string()
});
exports.approveChangeRequestSchema = zod_1.z.object({
    decision: zod_1.z.enum(['APPROVE', 'REJECT']),
    rejectionReason: zod_1.z.string().optional()
});
async function getOrgNodes(req, res, next) {
    try {
        const nodes = await client_js_1.prisma.orgNode.findMany({
            where: { tenantId: req.userScope.tenantId }
        });
        return res.status(200).json(nodes);
    }
    catch (error) {
        next(error);
    }
}
async function createOrgNode(req, res, next) {
    try {
        const { code, name, type, parentId } = req.body;
        let path = `/${code}`;
        if (parentId) {
            const parent = await client_js_1.prisma.orgNode.findUnique({ where: { id: parentId } });
            if (parent) {
                path = `${parent.path}/${code}`;
            }
        }
        const node = await client_js_1.prisma.orgNode.create({
            data: {
                tenantId: req.userScope.tenantId,
                code,
                name,
                type,
                parentId,
                path
            }
        });
        return res.status(201).json(node);
    }
    catch (error) {
        next(error);
    }
}
async function getUsers(req, res, next) {
    try {
        const users = await client_js_1.prisma.user.findMany({
            where: { tenantId: req.userScope.tenantId },
            include: { assignments: { include: { orgNode: true, department: true } } }
        });
        return res.status(200).json(users.map((u) => ({
            id: u.id,
            tenantId: u.tenantId,
            phoneMasked: u.phone.slice(-4),
            name: u.name,
            email: u.email,
            language: u.language,
            active: u.active,
            lastLoginAt: u.lastLoginAt?.toISOString() || null,
            assignments: u.assignments.map((a) => ({
                id: a.id,
                role: a.role,
                orgNodeId: a.orgNodeId,
                orgNodeName: a.orgNode.name,
                orgNodeType: a.orgNode.type,
                departmentId: a.departmentId,
                departmentName: a.department?.name || null
            }))
        })));
    }
    catch (error) {
        next(error);
    }
}
async function createUser(req, res, next) {
    try {
        const { phone, name, email, language } = req.body;
        const user = await client_js_1.prisma.user.create({
            data: {
                tenantId: req.userScope.tenantId,
                phone,
                name,
                email,
                language
            },
            include: { assignments: true }
        });
        return res.status(201).json({
            id: user.id,
            tenantId: user.tenantId,
            phoneMasked: user.phone.slice(-4),
            name: user.name,
            email: user.email,
            language: user.language,
            active: user.active,
            assignments: []
        });
    }
    catch (error) {
        next(error);
    }
}
async function getAssignments(req, res, next) {
    try {
        const assignments = await client_js_1.prisma.userAssignment.findMany({
            where: { tenantId: req.userScope.tenantId },
            include: { orgNode: true, department: true }
        });
        return res.status(200).json(assignments.map((a) => ({
            id: a.id,
            role: a.role,
            orgNodeId: a.orgNodeId,
            orgNodeName: a.orgNode.name,
            orgNodeType: a.orgNode.type,
            departmentId: a.departmentId,
            departmentName: a.department?.name || null
        })));
    }
    catch (error) {
        next(error);
    }
}
async function createAssignment(req, res, next) {
    try {
        const { userId, role, orgNodeId, departmentId } = req.body;
        const assignment = await client_js_1.prisma.userAssignment.create({
            data: {
                tenantId: req.userScope.tenantId,
                userId,
                role,
                orgNodeId,
                departmentId
            },
            include: { orgNode: true, department: true }
        });
        return res.status(201).json({
            id: assignment.id,
            role: assignment.role,
            orgNodeId: assignment.orgNodeId,
            orgNodeName: assignment.orgNode.name,
            orgNodeType: assignment.orgNode.type,
            departmentId: assignment.departmentId,
            departmentName: assignment.department?.name || null
        });
    }
    catch (error) {
        next(error);
    }
}
async function getCategories(req, res, next) {
    try {
        const categories = await client_js_1.prisma.category.findMany({
            where: { tenantId: req.userScope.tenantId }
        });
        return res.status(200).json(categories);
    }
    catch (error) {
        next(error);
    }
}
async function createCategory(req, res, next) {
    try {
        const { code, nameEn, nameMr } = req.body;
        const cat = await client_js_1.prisma.category.create({
            data: {
                tenantId: req.userScope.tenantId,
                code,
                nameEn,
                nameMr
            }
        });
        return res.status(201).json(cat);
    }
    catch (error) {
        next(error);
    }
}
async function getSubtypes(req, res, next) {
    try {
        const subtypes = await client_js_1.prisma.subtype.findMany({
            where: { tenantId: req.userScope.tenantId }
        });
        return res.status(200).json(subtypes);
    }
    catch (error) {
        next(error);
    }
}
async function createSubtype(req, res, next) {
    try {
        const { categoryId, departmentId, code, nameEn, nameMr, priority } = req.body;
        const sub = await client_js_1.prisma.subtype.create({
            data: {
                tenantId: req.userScope.tenantId,
                categoryId,
                departmentId,
                code,
                nameEn,
                nameMr,
                priority
            }
        });
        return res.status(201).json(sub);
    }
    catch (error) {
        next(error);
    }
}
async function getSettings(req, res, next) {
    try {
        const settings = await client_js_1.prisma.configSetting.findMany({
            where: { tenantId: req.userScope.tenantId }
        });
        return res.status(200).json(settings.map((s) => ({
            key: s.key,
            value: s.value,
            description: s.description,
            updatedAt: s.updatedAt.toISOString()
        })));
    }
    catch (error) {
        next(error);
    }
}
async function createSettingChangeRequest(req, res, next) {
    try {
        const { key, proposedValue } = req.body;
        const cr = await client_js_1.prisma.configChangeRequest.create({
            data: {
                tenantId: req.userScope.tenantId,
                key,
                proposedValue,
                requestedById: req.user.userId,
                status: 'PENDING'
            }
        });
        return res.status(201).json({
            id: cr.id,
            key: cr.key,
            proposedValue: cr.proposedValue,
            status: cr.status,
            createdAt: cr.createdAt.toISOString()
        });
    }
    catch (error) {
        next(error);
    }
}
async function approveSettingChangeRequest(req, res, next) {
    try {
        const { decision, rejectionReason } = req.body;
        const cr = await client_js_1.prisma.configChangeRequest.findUnique({
            where: { id: req.params.id }
        });
        if (!cr) {
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Change request not found', requestId: req.id });
        }
        if (decision === 'APPROVE') {
            await client_js_1.prisma.configChangeRequest.update({
                where: { id: cr.id },
                data: {
                    status: 'APPROVED',
                    approvedById: req.user.userId
                }
            });
            await client_js_1.prisma.configSetting.upsert({
                where: { tenantId_key: { tenantId: cr.tenantId, key: cr.key } },
                update: {
                    value: cr.proposedValue,
                    approvedById: req.user.userId
                },
                create: {
                    tenantId: cr.tenantId,
                    key: cr.key,
                    value: cr.proposedValue,
                    description: `Updated via Change Request ${cr.id}`,
                    approvedById: req.user.userId
                }
            });
            (0, settings_js_1.clearSettingsCache)();
        }
        else {
            await client_js_1.prisma.configChangeRequest.update({
                where: { id: cr.id },
                data: {
                    status: 'REJECTED',
                    approvedById: req.user.userId,
                    rejectionReason
                }
            });
        }
        return res.status(200).json({ success: true });
    }
    catch (error) {
        next(error);
    }
}
async function getDevices(req, res, next) {
    try {
        const devices = await client_js_1.prisma.device.findMany({
            where: { tenantId: req.userScope.tenantId },
            include: { user: true }
        });
        return res.status(200).json(devices.map((d) => ({
            id: d.id,
            userId: d.userId,
            userName: d.user.name,
            fingerprint: d.fingerprint,
            model: d.model,
            osVersion: d.osVersion,
            appVersion: d.appVersion,
            status: d.status,
            integrityVerdict: d.integrityVerdict,
            lastSeenAt: d.lastSeenAt?.toISOString() || null,
            createdAt: d.createdAt.toISOString()
        })));
    }
    catch (error) {
        next(error);
    }
}
async function approveDevice(req, res, next) {
    try {
        await client_js_1.prisma.device.update({
            where: { id: req.params.id },
            data: { status: 'APPROVED' }
        });
        return res.status(200).json({ success: true, status: 'APPROVED' });
    }
    catch (error) {
        next(error);
    }
}
async function revokeDevice(req, res, next) {
    try {
        await client_js_1.prisma.device.update({
            where: { id: req.params.id },
            data: { status: 'REVOKED' }
        });
        return res.status(200).json({ success: true, status: 'REVOKED' });
    }
    catch (error) {
        next(error);
    }
}
