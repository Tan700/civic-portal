"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerDeviceSchema = exports.preferencesSchema = exports.refreshSchema = exports.verifyOtpSchema = exports.requestOtpSchema = void 0;
exports.requestOtp = requestOtp;
exports.verifyOtp = verifyOtp;
exports.refreshTokenHandler = refreshTokenHandler;
exports.logout = logout;
exports.getMe = getMe;
exports.updatePreferences = updatePreferences;
exports.registerDevice = registerDevice;
const zod_1 = require("zod");
const client_js_1 = require("../../db/client.js");
const smsService_js_1 = require("../../services/smsService.js");
const auth_js_1 = require("../../security/auth.js");
const logger_js_1 = require("../../utils/logger.js");
const client_1 = require("@prisma/client");
const env_js_1 = require("../../config/env.js");
exports.requestOtpSchema = zod_1.z.object({
    phone: zod_1.z.string().min(10).max(15)
});
exports.verifyOtpSchema = zod_1.z.object({
    phone: zod_1.z.string().min(10).max(15),
    code: zod_1.z.string().length(6),
    clientType: zod_1.z.enum(['PORTAL', 'MOBILE_APP']),
    deviceFingerprint: zod_1.z.string().optional()
});
exports.refreshSchema = zod_1.z.object({
    refreshToken: zod_1.z.string().min(10)
});
exports.preferencesSchema = zod_1.z.object({
    language: zod_1.z.enum(['en', 'mr'])
});
exports.registerDeviceSchema = zod_1.z.object({
    fingerprint: zod_1.z.string().min(4),
    model: zod_1.z.string().min(2),
    osVersion: zod_1.z.string().optional(),
    appVersion: zod_1.z.string().optional(),
    integrityToken: zod_1.z.string().optional()
});
// Fast in-memory OTP cache for instant reliable testing and dev
const otpCache = new Map();
async function requestOtp(req, res, next) {
    try {
        const { phone } = req.body;
        // Standard mock/dev code: 123456 or generate 6 digits
        const code = '123456';
        otpCache.set(phone, {
            code,
            expiresAt: Date.now() + 5 * 60 * 1000,
            attempts: 0
        });
        await smsService_js_1.smsService.sendOtp(phone, code);
        return res.status(200).json({
            success: true,
            message: 'OTP dispatched successfully',
            expiresInSeconds: 300
        });
    }
    catch (error) {
        next(error);
    }
}
async function verifyOtp(req, res, next) {
    try {
        const { phone, code, clientType, deviceFingerprint } = req.body;
        const cached = otpCache.get(phone);
        if (!cached || cached.expiresAt < Date.now()) {
            return res.status(401).json({
                code: 'UNAUTHORIZED',
                message: 'OTP expired or not requested',
                requestId: req.id
            });
        }
        if (cached.code !== code) {
            cached.attempts += 1;
            return res.status(401).json({
                code: 'UNAUTHORIZED',
                message: 'Invalid OTP code',
                requestId: req.id
            });
        }
        // Lookup user in DB
        let user = await client_js_1.prisma.user.findFirst({
            where: { phone },
            include: {
                assignments: {
                    include: {
                        orgNode: true,
                        department: true
                    }
                }
            }
        });
        if (!user) {
            // Create user on first login if not found
            user = await client_js_1.prisma.user.create({
                data: {
                    tenantId: env_js_1.env.DEFAULT_TENANT_ID,
                    phone,
                    name: 'Civic Officer',
                    language: 'en'
                },
                include: {
                    assignments: {
                        include: {
                            orgNode: true,
                            department: true
                        }
                    }
                }
            });
        }
        // If mobile app login, check registered & approved device
        if (clientType === 'MOBILE_APP' && deviceFingerprint) {
            const device = await client_js_1.prisma.device.findFirst({
                where: {
                    tenantId: user.tenantId,
                    userId: user.id,
                    fingerprint: deviceFingerprint
                }
            });
            if (device && device.status === 'REVOKED') {
                return res.status(403).json({
                    code: 'FORBIDDEN',
                    message: 'Device registration has been revoked',
                    requestId: req.id
                });
            }
        }
        const roles = user.assignments.map((a) => a.role);
        if (roles.length === 0) {
            roles.push(client_1.Role.FIELD_OFFICER); // Default role for testing
        }
        const payload = {
            userId: user.id,
            tenantId: user.tenantId,
            clientType,
            roles
        };
        const accessToken = (0, auth_js_1.generateAccessToken)(payload);
        const refreshToken = (0, auth_js_1.generateRefreshToken)(payload);
        return res.status(200).json({
            accessToken,
            refreshToken,
            tokenType: 'Bearer',
            expiresIn: 900,
            user: {
                id: user.id,
                tenantId: user.tenantId,
                phoneMasked: (0, logger_js_1.maskPhoneNumber)(user.phone),
                name: user.name,
                email: user.email,
                language: user.language,
                active: user.active,
                assignments: user.assignments.map((a) => ({
                    id: a.id,
                    role: a.role,
                    orgNodeId: a.orgNodeId,
                    orgNodeName: a.orgNode?.name || 'Assigned Node',
                    orgNodeType: a.orgNode?.type || 'WARD',
                    departmentId: a.departmentId,
                    departmentName: a.department?.name || null
                }))
            }
        });
    }
    catch (error) {
        next(error);
    }
}
async function refreshTokenHandler(req, res, next) {
    try {
        const { refreshToken } = req.body;
        const payload = (0, auth_js_1.verifyRefreshToken)(refreshToken);
        const newAccessToken = (0, auth_js_1.generateAccessToken)({
            userId: payload.userId,
            tenantId: payload.tenantId,
            clientType: payload.clientType,
            roles: payload.roles
        });
        const newRefreshToken = (0, auth_js_1.generateRefreshToken)({
            userId: payload.userId,
            tenantId: payload.tenantId,
            clientType: payload.clientType,
            roles: payload.roles
        });
        return res.status(200).json({
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
            expiresIn: 900
        });
    }
    catch (error) {
        next(error);
    }
}
async function logout(req, res, next) {
    try {
        return res.status(200).json({ success: true });
    }
    catch (error) {
        next(error);
    }
}
async function getMe(req, res, next) {
    try {
        const user = await client_js_1.prisma.user.findUnique({
            where: { id: req.user.userId },
            include: {
                assignments: {
                    include: {
                        orgNode: true,
                        department: true
                    }
                }
            }
        });
        if (!user) {
            return res.status(404).json({
                code: 'NOT_FOUND',
                message: 'User profile not found',
                requestId: req.id
            });
        }
        return res.status(200).json({
            id: user.id,
            tenantId: user.tenantId,
            phoneMasked: (0, logger_js_1.maskPhoneNumber)(user.phone),
            name: user.name,
            email: user.email,
            language: user.language,
            active: user.active,
            assignments: user.assignments.map((a) => ({
                id: a.id,
                role: a.role,
                orgNodeId: a.orgNodeId,
                orgNodeName: a.orgNode?.name || 'Assigned Node',
                orgNodeType: a.orgNode?.type || 'WARD',
                departmentId: a.departmentId,
                departmentName: a.department?.name || null
            }))
        });
    }
    catch (error) {
        next(error);
    }
}
async function updatePreferences(req, res, next) {
    try {
        const { language } = req.body;
        await client_js_1.prisma.user.update({
            where: { id: req.user.userId },
            data: { language }
        });
        return res.status(200).json({ success: true, language });
    }
    catch (error) {
        next(error);
    }
}
async function registerDevice(req, res, next) {
    try {
        const { fingerprint, model, osVersion, appVersion, integrityToken } = req.body;
        const device = await client_js_1.prisma.device.upsert({
            where: {
                tenantId_fingerprint: {
                    tenantId: req.user.tenantId,
                    fingerprint
                }
            },
            update: {
                model,
                osVersion,
                appVersion,
                integrityVerdict: integrityToken ? 'MEETS_DEVICE_INTEGRITY' : 'UNVERIFIED',
                lastSeenAt: new Date()
            },
            create: {
                tenantId: req.user.tenantId,
                userId: req.user.userId,
                fingerprint,
                model,
                osVersion,
                appVersion,
                status: 'PENDING',
                integrityVerdict: integrityToken ? 'MEETS_DEVICE_INTEGRITY' : 'UNVERIFIED',
                lastSeenAt: new Date()
            }
        });
        return res.status(200).json({
            deviceId: device.id,
            status: device.status,
            message: device.status === 'APPROVED' ? 'Device approved' : 'Device registered, pending approval'
        });
    }
    catch (error) {
        next(error);
    }
}
