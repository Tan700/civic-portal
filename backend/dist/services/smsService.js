"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.smsService = exports.StubSmsService = void 0;
const logger_js_1 = require("../utils/logger.js");
class StubSmsService {
    async sendOtp(phone, code) {
        // Development stub: log code for local testing, never in production
        if (process.env.NODE_ENV !== 'production') {
            logger_js_1.logger.info({ msg: '[STUB SMS PROVIDER] Dispatched OTP verification code', codeLength: code.length });
        }
        return true;
    }
}
exports.StubSmsService = StubSmsService;
exports.smsService = new StubSmsService();
