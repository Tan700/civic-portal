"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = requireAuth;
exports.requireRoles = requireRoles;
const auth_js_1 = require("../security/auth.js");
const client_1 = require("@prisma/client");
function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            code: 'UNAUTHORIZED',
            message: 'Authorization Bearer token required',
            requestId: req.id
        });
    }
    const token = authHeader.split(' ')[1];
    try {
        const payload = (0, auth_js_1.verifyAccessToken)(token);
        req.user = payload;
        // Build default UserScope from payload for quick checks; handlers can enrich via DB
        req.userScope = {
            tenantId: payload.tenantId,
            userId: payload.userId,
            roles: payload.roles,
            allowedWardNodeIds: req.headers['x-assigned-wards']?.split(',').filter(Boolean) || [],
            departmentId: req.headers['x-department-id'] || null,
            canSeeAllWardComplaints: req.headers['x-see-all-ward-complaints'] === 'true',
            isCityWide: payload.roles.includes('SUPER_ADMIN') || payload.roles.includes('COMMISSIONER')
        };
        next();
    }
    catch (err) {
        return res.status(401).json({
            code: 'UNAUTHORIZED',
            message: 'Invalid or expired token',
            requestId: req.id
        });
    }
}
function requireRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                code: 'UNAUTHORIZED',
                message: 'Authentication required',
                requestId: req.id
            });
        }
        const userRoles = req.user.roles;
        const hasRole = allowedRoles.some((r) => userRoles.includes(r));
        if (!hasRole && !userRoles.includes(client_1.Role.SUPER_ADMIN)) {
            return res.status(403).json({
                code: 'FORBIDDEN',
                message: `Insufficient permissions. Allowed roles: ${allowedRoles.join(', ')}`,
                requestId: req.id
            });
        }
        next();
    };
}
