"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const botController_js_1 = require("./botController.js");
const validationMiddleware_js_1 = require("../../middleware/validationMiddleware.js");
const idempotencyMiddleware_js_1 = require("../../middleware/idempotencyMiddleware.js");
const router = (0, express_1.Router)();
// Service-to-service bot integration
router.post('/integrations/bot/complaints', idempotencyMiddleware_js_1.idempotencyMiddleware, (0, validationMiddleware_js_1.validateRequest)({ body: botController_js_1.botComplaintSchema }), botController_js_1.createBotComplaint);
router.post('/integrations/bot/message-status', (0, validationMiddleware_js_1.validateRequest)({ body: botController_js_1.messageStatusSchema }), botController_js_1.recordMessageStatus);
router.post('/integrations/bot/citizen-confirmation', (0, validationMiddleware_js_1.validateRequest)({ body: botController_js_1.citizenConfirmationSchema }), botController_js_1.recordCitizenConfirmation);
exports.default = router;
