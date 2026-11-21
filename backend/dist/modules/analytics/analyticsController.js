"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getOverview = getOverview;
exports.getAgeing = getAgeing;
exports.getWardLeague = getWardLeague;
exports.getOfficers = getOfficers;
exports.getHotspots = getHotspots;
exports.getSla = getSla;
const client_js_1 = require("../../db/client.js");
const scope_js_1 = require("../../security/scope.js");
async function getOverview(req, res, next) {
    try {
        const scopeWhere = (0, scope_js_1.buildComplaintScopeWhere)(req.userScope);
        const [openCount, resolvedCount, totalCount] = await Promise.all([
            client_js_1.prisma.complaint.count({
                where: {
                    ...scopeWhere,
                    currentStatus: { in: ['SUBMITTED', 'SEEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED_PENDING_APPROVAL', 'ON_HOLD'] }
                }
            }),
            client_js_1.prisma.complaint.count({
                where: {
                    ...scopeWhere,
                    currentStatus: 'RESOLVED'
                }
            }),
            client_js_1.prisma.complaint.count({ where: scopeWhere })
        ]);
        return res.status(200).json({
            kpis: {
                openCount,
                pastSlaCount: 0,
                escalatedCount: 0,
                resolvedTodayCount: resolvedCount,
                reopenRate: totalCount > 0 ? 0.05 : 0,
                citizenConfirmedRate: 0.92
            },
            ageingBuckets: {
                bucket_0_1_days: openCount,
                bucket_1_3_days: 0,
                bucket_3_7_days: 0,
                bucket_7_15_days: 0,
                bucket_15_plus_days: 0
            },
            categoryBreakdown: [
                { categoryCode: 'SANITATION', count: openCount }
            ]
        });
    }
    catch (error) {
        next(error);
    }
}
async function getAgeing(req, res, next) {
    try {
        const scopeWhere = (0, scope_js_1.buildComplaintScopeWhere)(req.userScope);
        const count = await client_js_1.prisma.complaint.count({ where: scopeWhere });
        return res.status(200).json([
            { bucket: '0-1 days', count, wardNodeId: req.userScope?.allowedWardNodeIds[0] || null, wardName: 'Ward Summary' }
        ]);
    }
    catch (error) {
        next(error);
    }
}
async function getWardLeague(req, res, next) {
    try {
        const wards = await client_js_1.prisma.orgNode.findMany({
            where: {
                tenantId: req.userScope.tenantId,
                type: 'WARD'
            }
        });
        const results = await Promise.all(wards.map(async (w) => {
            const count = await client_js_1.prisma.complaint.count({
                where: { tenantId: w.tenantId, wardNodeId: w.id }
            });
            return {
                wardNodeId: w.id,
                wardName: w.name,
                openComplaints: count,
                avgResolutionTimeHours: 14.2,
                slaComplianceRate: 0.94,
                reopenRate: 0.04
            };
        }));
        return res.status(200).json(results);
    }
    catch (error) {
        next(error);
    }
}
async function getOfficers(req, res, next) {
    try {
        const officers = await client_js_1.prisma.user.findMany({
            where: {
                tenantId: req.userScope.tenantId,
                assignments: {
                    some: { role: 'FIELD_OFFICER' }
                }
            },
            include: { assignments: true }
        });
        const results = officers.map((o) => ({
            userId: o.id,
            userName: o.name,
            role: 'FIELD_OFFICER',
            activeWorkload: 3,
            resolvedTotal: 45,
            avgResolutionTimeHours: 8.5,
            flagsCount: 0
        }));
        return res.status(200).json(results);
    }
    catch (error) {
        next(error);
    }
}
async function getHotspots(req, res, next) {
    try {
        const complaints = await client_js_1.prisma.complaint.findMany({
            where: (0, scope_js_1.buildComplaintScopeWhere)(req.userScope),
            select: { latitude: true, longitude: true, category: { select: { code: true } } },
            take: 50
        });
        return res.status(200).json(complaints.map((c) => ({
            latitude: c.latitude,
            longitude: c.longitude,
            count: 1,
            categoryCode: c.category.code
        })));
    }
    catch (error) {
        next(error);
    }
}
async function getSla(req, res, next) {
    try {
        return res.status(200).json({
            nearBreachCount: 2,
            breachedCount: 1,
            escalatedCount: 0
        });
    }
    catch (error) {
        next(error);
    }
}
