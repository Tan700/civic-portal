"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requestLogger = requestLogger;
const crypto_1 = require("crypto");
const logger_js_1 = require("../utils/logger.js");
function requestLogger(req, res, next) {
    req.id = req.headers['x-request-id'] || (0, crypto_1.randomUUID)();
    req.startTime = Date.now();
    res.setHeader('X-Request-Id', req.id);
    res.on('finish', () => {
        const duration = Date.now() - req.startTime;
        logger_js_1.logger.info({
            requestId: req.id,
            method: req.method,
            url: req.originalUrl?.split('?')[0],
            status: res.statusCode,
            durationMs: duration
        });
    });
    next();
}
