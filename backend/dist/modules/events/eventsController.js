"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAuditLog = getAuditLog;
exports.getEventsStream = getEventsStream;
const client_js_1 = require("../../db/client.js");
async function getAuditLog(req, res, next) {
    try {
        const logs = await client_js_1.prisma.auditLog.findMany({
            where: { tenantId: req.userScope.tenantId },
            orderBy: { createdAt: 'desc' },
            take: 50
        });
        return res.status(200).json({
            items: logs.map((l) => ({
                id: l.id,
                actorId: l.actorId,
                actorRole: l.actorRole,
                action: l.action,
                entityType: l.entityType,
                entityId: l.entityId,
                createdAt: l.createdAt.toISOString()
            })),
            total: logs.length
        });
    }
    catch (error) {
        next(error);
    }
}
function getEventsStream(req, res) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.write(`data: ${JSON.stringify({ type: 'CONNECTED', message: 'SSE connection established' })}\n\n`);
    const keepAliveInterval = setInterval(() => {
        res.write(': keepalive\n\n');
    }, 15000);
    req.on('close', () => {
        clearInterval(keepAliveInterval);
    });
}
