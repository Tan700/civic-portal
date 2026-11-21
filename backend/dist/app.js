"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const requestLogger_js_1 = require("./middleware/requestLogger.js");
const errorHandler_js_1 = require("./middleware/errorHandler.js");
const authRoutes_js_1 = __importDefault(require("./modules/auth/authRoutes.js"));
const complaintsRoutes_js_1 = __importDefault(require("./modules/complaints/complaintsRoutes.js"));
const analyticsRoutes_js_1 = __importDefault(require("./modules/analytics/analyticsRoutes.js"));
const integrityRoutes_js_1 = __importDefault(require("./modules/integrity/integrityRoutes.js"));
const adminRoutes_js_1 = __importDefault(require("./modules/admin/adminRoutes.js"));
const reportsRoutes_js_1 = __importDefault(require("./modules/reports/reportsRoutes.js"));
const eventsRoutes_js_1 = __importDefault(require("./modules/events/eventsRoutes.js"));
const botRoutes_js_1 = __importDefault(require("./modules/integrations/botRoutes.js"));
const storageService_js_1 = require("./services/storageService.js");
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, helmet_1.default)());
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '10mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    app.use(requestLogger_js_1.requestLogger);
    // Health check
    app.get('/health', (_req, res) => {
        res.status(200).json({ status: 'ok', time: new Date().toISOString() });
    });
    // Storage download endpoint for signed URLs
    app.get('/api/v1/storage/:key', (req, res, next) => {
        try {
            const stream = storageService_js_1.storageService.getFileStream(req.params.key);
            res.setHeader('Content-Type', 'image/jpeg');
            stream.pipe(res);
        }
        catch (err) {
            next(err);
        }
    });
    // Mount API modules under /api/v1
    const apiRouter = express_1.default.Router();
    apiRouter.use(authRoutes_js_1.default);
    apiRouter.use(complaintsRoutes_js_1.default);
    apiRouter.use(analyticsRoutes_js_1.default);
    apiRouter.use(integrityRoutes_js_1.default);
    apiRouter.use(adminRoutes_js_1.default);
    apiRouter.use(reportsRoutes_js_1.default);
    apiRouter.use(eventsRoutes_js_1.default);
    apiRouter.use(botRoutes_js_1.default);
    app.use('/api/v1', apiRouter);
    // Error handling
    app.use(errorHandler_js_1.errorHandler);
    return app;
}
