import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';

export const createReportSchema = z.object({
  type: z.enum(['SLA_SUMMARY', 'WARD_PERFORMANCE', 'AUDIT_LOG']),
  scopeType: z.enum(['ALL', 'ZONE', 'WARD', 'DEPARTMENT']).default('ALL'),
  scopeId: z.string().uuid().optional(),
  dateRangeStart: z.string().optional(),
  dateRangeEnd: z.string().optional(),
  language: z.enum(['en', 'mr']).default('en'),
  format: z.enum(['PDF', 'EXCEL'])
});

export async function createReport(req: Request, res: Response, next: NextFunction) {
  try {
    const { type, scopeType, scopeId, dateRangeStart, dateRangeEnd, language, format } = req.body;

    const report = await prisma.report.create({
      data: {
        tenantId: req.userScope!.tenantId,
        type,
        scopeType,
        scopeId,
        dateRangeStart: dateRangeStart ? new Date(dateRangeStart) : null,
        dateRangeEnd: dateRangeEnd ? new Date(dateRangeEnd) : null,
        language,
        format,
        status: 'COMPLETED',
        storageKey: `report_${type}_${Date.now()}.${format.toLowerCase()}`,
        requestedById: req.user!.userId
      }
    });

    return res.status(202).json({
      reportId: report.id,
      status: report.status
    });
  } catch (error) {
    next(error);
  }
}

export async function getReportStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const report = await prisma.report.findUnique({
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
  } catch (error) {
    next(error);
  }
}

export async function downloadReport(req: Request, res: Response, next: NextFunction) {
  try {
    const report = await prisma.report.findUnique({
      where: { id: req.params.id }
    });

    if (!report || report.status !== 'COMPLETED') {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Report not ready or not found', requestId: req.id });
    }

    res.setHeader('Content-Type', report.format === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="report_${report.id}.${report.format.toLowerCase()}"`);
    return res.send(Buffer.from('MUNICIPAL CIVIC REPORT EXPORT'));
  } catch (error) {
    next(error);
  }
}
