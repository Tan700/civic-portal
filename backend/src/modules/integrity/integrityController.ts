import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';

export const resolveFlagSchema = z.object({
  status: z.enum(['CONFIRMED', 'DISMISSED', 'AUDIT_REQUESTED']),
  note: z.string().min(3)
});

export const auditResultSchema = z.object({
  result: z.enum(['PASS', 'FAIL']),
  notes: z.string().min(3),
  auditPhotoKey: z.string().optional()
});

export async function listFlags(req: Request, res: Response, next: NextFunction) {
  try {
    const flags = await prisma.integrityFlag.findMany({
      where: { tenantId: req.userScope!.tenantId },
      include: {
        subjectUser: true,
        complaint: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return res.status(200).json(
      flags.map((f) => ({
        id: f.id,
        tenantId: f.tenantId,
        type: f.type,
        severity: f.severity,
        subjectUserId: f.subjectUserId,
        subjectUserName: f.subjectUser?.name || null,
        complaintId: f.complaintId,
        complaintNumber: f.complaint?.number || null,
        evidenceRefs: JSON.parse(f.evidenceRefs || '{}'),
        status: f.status,
        reviewerName: null,
        resolutionNote: f.resolutionNote,
        resolvedAt: f.resolvedAt?.toISOString() || null,
        createdAt: f.createdAt.toISOString()
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function getFlagById(req: Request, res: Response, next: NextFunction) {
  try {
    const flag = await prisma.integrityFlag.findUnique({
      where: { id: req.params.id },
      include: {
        subjectUser: true,
        complaint: true
      }
    });

    if (!flag) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Flag not found', requestId: req.id });
    }

    return res.status(200).json({
      id: flag.id,
      tenantId: flag.tenantId,
      type: flag.type,
      severity: flag.severity,
      subjectUserId: flag.subjectUserId,
      subjectUserName: flag.subjectUser?.name || null,
      complaintId: flag.complaintId,
      complaintNumber: flag.complaint?.number || null,
      evidenceRefs: JSON.parse(flag.evidenceRefs || '{}'),
      status: flag.status,
      reviewerName: null,
      resolutionNote: flag.resolutionNote,
      resolvedAt: flag.resolvedAt?.toISOString() || null,
      createdAt: flag.createdAt.toISOString()
    });
  } catch (error) {
    next(error);
  }
}

export async function resolveFlag(req: Request, res: Response, next: NextFunction) {
  try {
    const { status, note } = req.body;
    await prisma.integrityFlag.update({
      where: { id: req.params.id },
      data: {
        status,
        resolutionNote: note,
        resolvedAt: new Date()
      }
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function listAudits(req: Request, res: Response, next: NextFunction) {
  try {
    const audits = await prisma.audit.findMany({
      where: { tenantId: req.userScope!.tenantId },
      include: {
        complaint: true,
        auditor: true
      }
    });

    return res.status(200).json(
      audits.map((a) => ({
        id: a.id,
        complaintId: a.complaintId,
        complaintNumber: a.complaint.number,
        auditorId: a.auditorId,
        auditorName: a.auditor?.name || null,
        sampleReason: a.sampleReason,
        status: a.status,
        result: a.result,
        findingNotes: a.findingNotes,
        auditPhotoSignedUrl: null,
        dueDate: a.dueDate.toISOString(),
        completedAt: a.completedAt?.toISOString() || null
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function recordAuditResult(req: Request, res: Response, next: NextFunction) {
  try {
    const { result, notes, auditPhotoKey } = req.body;
    await prisma.audit.update({
      where: { id: req.params.id },
      data: {
        result,
        findingNotes: notes,
        auditPhotoKey,
        status: 'COMPLETED',
        completedAt: new Date()
      }
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
}
