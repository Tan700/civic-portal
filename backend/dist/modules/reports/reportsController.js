"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createReportSchema = void 0;
exports.createReport = createReport;
exports.getReportStatus = getReportStatus;
exports.downloadReport = downloadReport;
const zod_1 = require("zod");
const client_js_1 = require("../../db/client.js");
exports.createReportSchema = zod_1.z.object({
    type: zod_1.z.enum(['SLA_SUMMARY', 'WARD_PERFORMANCE', 'AUDIT_LOG']),
    scopeType: zod_1.z.enum(['ALL', 'ZONE', 'WARD', 'DEPARTMENT']).default('ALL'),
    scopeId: zod_1.z.string().uuid().optional(),
    dateRangeStart: zod_1.z.string().optional(),
    dateRangeEnd: zod_1.z.string().optional(),
    language: zod_1.z.enum(['en', 'mr']).default('en'),
    format: zod_1.z.enum(['PDF', 'EXCEL'])
});
async function createReport(req, res, next) {
    try {
        const { type, scopeType, scopeId, dateRangeStart, dateRangeEnd, language, format } = req.body;
        const report = await client_js_1.prisma.report.create({
            data: {
                tenantId: req.userScope.tenantId,
                type,
                scopeType,
                scopeId,
                dateRangeStart: dateRangeStart ? new Date(dateRangeStart) : null,
                dateRangeEnd: dateRangeEnd ? new Date(dateRangeEnd) : null,
                language,
                format,
                status: 'COMPLETED',
                storageKey: `report_${type}_${Date.now()}.${format.toLowerCase()}`,
                requestedById: req.user.userId
            }
        });
        return res.status(202).json({
            reportId: report.id,
            status: report.status
        });
    }
    catch (error) {
        next(error);
    }
}
async function getReportStatus(req, res, next) {
    try {
        const report = await client_js_1.prisma.report.findUnique({
            where: { id: req.params.id }
        });
        if (!report) {
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Report not found', requestId: req.id });
        }
        return res.status(200).json({
            reportId: report.id,
            status: report.status,
            downloadReady: report.status === 'COMPLETED'
        });
    }
    catch (error) {
        next(error);
    }
}
async function downloadReport(req, res, next) {
    try {
        const report = await client_js_1.prisma.report.findUnique({
            where: { id: req.params.id }
        });
        if (!report || report.status !== 'COMPLETED') {
            return res.status(404).json({ code: 'NOT_FOUND', message: 'Report not ready or not found', requestId: req.id });
        }
        res.setHeader('Content-Type', report.format === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="report_${report.id}.${report.format.toLowerCase()}"`);
        return res.send(Buffer.from('MUNICIPAL CIVIC REPORT EXPORT'));
    }
    catch (error) {
        next(error);
    }
}
