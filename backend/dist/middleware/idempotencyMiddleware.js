"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.idempotencyMiddleware = idempotencyMiddleware;
// In-memory idempotency cache for fast execution
const idempotencyStore = new Map();
function idempotencyMiddleware(req, res, next) {
    const key = req.headers['idempotency-key'];
    if (!key) {
        return next();
    }
    const cached = idempotencyStore.get(key);
    if (cached && cached.expiresAt > Date.now()) {
        return res.status(cached.statusCode).json(cached.body);
    }
    const originalJson = res.json.bind(res);
    res.json = (body) => {
        idempotencyStore.set(key, {
            statusCode: res.statusCode,
            body,
            expiresAt: Date.now() + 24 * 3600 * 1000 // 24 hours
        });
        return originalJson(body);
    };
    next();
}
