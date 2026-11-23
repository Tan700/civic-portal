import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { maskPhoneNumber } from '../../utils/logger.js';
import { getSetting } from '../../config/settings.js';
import { ComplaintStatus, Priority } from '@prisma/client';
import { env } from '../../config/env.js';

export const botComplaintSchema = z.object({
  citizenPhone: z.string().min(10),
  citizenReference: z.string().optional(),
  categoryCode: z.string().min(2),
  subtypeCode: z.string().min(2),
  description: z.string().min(5),
  addressText: z.string().min(3),
  landmark: z.string().optional(),
  latitude: z.number(),
  longitude: z.number(),
  accuracy: z.number().optional(),
  wardNodeId: z.string().uuid(),
  citizenPhotoUrl: z.string().url().optional()
});

export const messageStatusSchema = z.object({
  whatsappMessageId: z.string(),
  status: z.enum(['SENT', 'DELIVERED', 'READ', 'FAILED']),
  timestamp: z.string().datetime().optional()
});

export const citizenConfirmationSchema = z.object({
  complaintId: z.string().uuid(),
  fixed: z.boolean(),
  comment: z.string().optional()
});

export async function createBotComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const data = req.body;
    const tenantId = (req.headers['x-tenant-id'] as string) || env.DEFAULT_TENANT_ID;

    const [category, subtype, ward] = await Promise.all([
      prisma.category.findFirst({ where: { tenantId, code: data.categoryCode } }),
      prisma.subtype.findFirst({ where: { tenantId, code: data.subtypeCode } }),
      prisma.orgNode.findFirst({ where: { tenantId, id: data.wardNodeId } })
    ]);

    if (!category || !subtype || !ward) {
      return res.status(400).json({
        code: 'INVALID_METADATA',
        message: 'Category, subtype, or ward not found in system',
        requestId: req.id
      });
    }

    const complaintCount = await prisma.complaint.count({ where: { tenantId } });
    const complaintNumber = `CMP-${new Date().getFullYear()}-${String(complaintCount + 1).padStart(4, '0')}`;
    const citizenRef = data.citizenReference || `CIT-${Date.now().toString().slice(-6)}`;

    // Check for nearby duplicate complaint within duplicate radius & window using PostGIS ST_DWithin on geography
    const dupRadius = await getSetting(prisma, tenantId, 'duplicate_complaint_radius_meters');
    const dupHours = await getSetting(prisma, tenantId, 'duplicate_complaint_window_hours');
    const windowStart = new Date(Date.now() - dupHours * 3600 * 1000);

    const nearbyDuplicates = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT c.id
      FROM complaints c
      WHERE c."tenantId" = ${tenantId}
        AND c."subtypeId" = ${subtype.id}
        AND c."currentStatus" NOT IN ('CLOSED_FAKE', 'CLOSED_DUPLICATE', 'RESOLVED')
        AND c."createdAt" >= ${windowStart}
        AND ST_DWithin(
          c.location,
          ST_SetSRID(ST_MakePoint(${data.longitude}, ${data.latitude}), 4326)::geography,
          ${dupRadius}
        )
      ORDER BY c."createdAt" DESC
      LIMIT 1
    `;

    const duplicateOf: string | null = nearbyDuplicates.length > 0 ? nearbyDuplicates[0].id : null;

    const complaint = await prisma.complaint.create({
      data: {
        tenantId,
        number: complaintNumber,
        citizenReference: citizenRef,
        citizenPhoneMasked: maskPhoneNumber(data.citizenPhone),
        citizenPhoneEncrypted: `enc_${data.citizenPhone}`,
        categoryId: category.id,
        subtypeId: subtype.id,
        departmentId: subtype.departmentId,
        wardNodeId: ward.id,
        description: data.description,
        addressText: data.addressText,
        landmark: data.landmark,
        latitude: data.latitude,
        longitude: data.longitude,
        accuracy: data.accuracy,
        currentStatus: duplicateOf ? ComplaintStatus.CLOSED_DUPLICATE : ComplaintStatus.SUBMITTED,
        priority: subtype.priority,
        source: 'WHATSAPP_BOT'
      }
    });

    await prisma.complaintEvent.create({
      data: {
        tenantId,
        complaintId: complaint.id,
        actorName: 'Resident via WhatsApp Bot',
        role: 'FIELD_OFFICER', // Virtual actor
        action: 'SUBMITTED',
        toStatus: complaint.currentStatus,
        reason: duplicateOf ? `Auto-linked duplicate of complaint ${duplicateOf}` : undefined
      }
    });

    return res.status(201).json({
      id: complaint.id,
      number: complaint.number,
      status: complaint.currentStatus
    });
  } catch (error) {
    next(error);
  }
}

export async function recordMessageStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const { whatsappMessageId: _whatsappMessageId, status, timestamp: _timestamp } = req.body;
    return res.status(200).json({ success: true, status });
  } catch (error) {
    next(error);
  }
}

export async function recordCitizenConfirmation(req: Request, res: Response, next: NextFunction) {
  try {
    const { complaintId, fixed, comment } = req.body;
    const complaint = await prisma.complaint.findUnique({
      where: { id: complaintId },
      include: {
        events: {
          where: { action: 'SUBMIT_RESOLUTION' },
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      }
    });

    if (!complaint) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Complaint not found', requestId: req.id });
    }

    if (!fixed) {
      // Reopen complaint and create an integrity flag against resolver's record
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: {
          currentStatus: ComplaintStatus.REOPENED,
          currentOwnerId: null
        }
      });

      const resolverId = complaint.events[0]?.actorId || complaint.currentOwnerId;

      await prisma.integrityFlag.create({
        data: {
          tenantId: complaint.tenantId,
          type: 'CITIZEN_REJECTED_RESOLUTION',
          severity: Priority.HIGH,
          subjectUserId: resolverId,
          complaintId: complaint.id,
          evidenceRefs: JSON.stringify({ comment, feedback: 'NOT_FIXED' }),
          status: 'OPEN'
        }
      });

      await prisma.complaintEvent.create({
        data: {
          tenantId: complaint.tenantId,
          complaintId: complaint.id,
          actorName: 'Citizen via Bot',
          role: 'FIELD_OFFICER',
          action: 'CITIZEN_FEEDBACK_REOPENED',
          fromStatus: complaint.currentStatus,
          toStatus: ComplaintStatus.REOPENED,
          reason: comment || 'Citizen reported issue is NOT fixed'
        }
      });

      return res.status(200).json({ success: true, reopened: true });
    }

    return res.status(200).json({ success: true, reopened: false });
  } catch (error) {
    next(error);
  }
}
