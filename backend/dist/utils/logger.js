"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
exports.maskPhoneNumber = maskPhoneNumber;
const pino_1 = __importDefault(require("pino"));
// Redact phone numbers, coordinates, tokens, signed URLs, passwords, OTPs
const REDACTION_PATHS = [
    'req.headers.authorization',
    'req.headers["x-bot-signature"]',
    'req.headers["x-integrity-token"]',
    'req.body.code',
    'req.body.token',
    'req.body.password',
    'req.body.deviceIntegrityToken',
    'req.body.refreshToken',
    'req.body.citizenPhone',
    'req.body.phone',
    'req.body.latitude',
    'req.body.longitude',
    'req.body.coords',
    'res.body.accessToken',
    'res.body.refreshToken'
];
exports.logger = (0, pino_1.default)({
    level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
    redact: {
        paths: REDACTION_PATHS,
        censor: '[REDACTED]'
    },
    formatters: {
        level(label) {
            return { level: label };
        }
    },
    serializers: {
        req(req) {
            return {
                id: req.id,
                method: req.method,
                url: req.url?.split('?')[0] // strip query string to avoid leaking signed URL params
            };
        }
    }
});
/**
 * Mask phone number: e.g. "+919820123456" -> "+91 ****** 3456"
 */
function maskPhoneNumber(phone) {
    if (!phone || phone.length < 6)
        return '******';
    const last4 = phone.slice(-4);
    const prefix = phone.startsWith('+') ? phone.slice(0, 3) : '';
    return `${prefix} ****** ${last4}`.trim();
}
