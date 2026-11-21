"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const authController_js_1 = require("./authController.js");
const validationMiddleware_js_1 = require("../../middleware/validationMiddleware.js");
const authMiddleware_js_1 = require("../../middleware/authMiddleware.js");
const client_1 = require("@prisma/client");
const router = (0, express_1.Router)();
// Public auth endpoints
router.post('/auth/otp/request', (0, validationMiddleware_js_1.validateRequest)({ body: authController_js_1.requestOtpSchema }), authController_js_1.requestOtp);
router.post('/auth/otp/verify', (0, validationMiddleware_js_1.validateRequest)({ body: authController_js_1.verifyOtpSchema }), authController_js_1.verifyOtp);
router.post('/auth/refresh', (0, validationMiddleware_js_1.validateRequest)({ body: authController_js_1.refreshSchema }), authController_js_1.refreshTokenHandler);
// Protected identity endpoints
router.post('/auth/logout', authMiddleware_js_1.requireAuth, authController_js_1.logout);
router.get('/me', authMiddleware_js_1.requireAuth, authController_js_1.getMe);
router.patch('/me/preferences', authMiddleware_js_1.requireAuth, (0, validationMiddleware_js_1.validateRequest)({ body: authController_js_1.preferencesSchema }), authController_js_1.updatePreferences);
router.post('/devices/register', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.FIELD_OFFICER, client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ body: authController_js_1.registerDeviceSchema }), authController_js_1.registerDevice);
exports.default = router;
