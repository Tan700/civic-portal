"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = errorHandler;
const zod_1 = require("zod");
const logger_js_1 = require("../utils/logger.js");
function errorHandler(err, req, res, _next) {
    const requestId = req.id || 'unknown';
    if (err instanceof zod_1.ZodError) {
        return res.status(400).json({
            code: 'VALIDATION_ERROR',
            message: 'Invalid request input parameters or payload',
            requestId,
            details: err.flatten()
        });
    }
    const message = err.message || 'Internal server error';
    if (message.startsWith('FORBIDDEN') || message.includes('Forbidden') || message.includes('SEPARATION_OF_DUTIES')) {
        return res.status(403).json({
            code: 'FORBIDDEN',
            message,
            requestId
        });
    }
    if (message.startsWith('NOT_FOUND') || message.includes('not found')) {
        return res.status(404).json({
            code: 'NOT_FOUND',
            message,
            requestId
        });
    }
    if (message.startsWith('UNAUTHORIZED') || message.includes('jwt') || message.includes('token')) {
        return res.status(401).json({
            code: 'UNAUTHORIZED',
            message,
            requestId
        });
    }
    logger_js_1.logger.error({
        requestId,
        error: message,
        stack: err.stack
    });
    return res.status(500).json({
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred',
        requestId
    });
}
