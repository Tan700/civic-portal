import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../db/client.js';

export interface NotificationMessageTemplate {
  title: string;
  message: string;
}

export const NOTIFICATION_CATALOG: Record<
  string,
  { en: NotificationMessageTemplate; mr?: Partial<NotificationMessageTemplate> }
> = {
  NEW_COMPLAINT: {
    en: {
      title: 'New complaint reported in {wardName}',
      message: 'Complaint #{complaintNumber} ({categoryName}) requires triage.'
    },
    mr: {
      title: '{wardName} मध्ये नवीन तक्रार नोंदवली',
      message: 'तक्रार #{complaintNumber} ({categoryName}) तपासणी आवश्यक आहे.'
    }
  },
  ASSIGNMENT: {
    en: {
      title: 'Complaint assigned to you',
      message: 'Complaint #{complaintNumber} ({categoryName}) has been assigned to you.'
    },
    mr: {
      title: 'तुम्हाला तक्रार सोपवली आहे',
      message: 'तक्रार #{complaintNumber} ({categoryName}) तुमच्याकडे सोपवली गेली आहे.'
    }
  },
  REVIEW_REQUESTED: {
    en: {
      title: 'Resolution submitted for review',
      message: 'Complaint #{complaintNumber} resolution is pending approval.'
    },
    mr: {
      title: 'निवारण पुनरावलोकनासाठी सादर',
      message: 'तक्रार #{complaintNumber} चे निवारण मंजुरीच्या प्रतीक्षेत आहे.'
    }
  },
  REJECTED: {
    en: {
      title: 'Resolution rejected',
      message: 'Complaint #{complaintNumber} resolution was rejected.'
    },
    mr: {
      title: 'निवारण नाकारले',
      message: 'तक्रार #{complaintNumber} चे निवारण नाकारले गेले आहे.'
    }
  },
  REOPENED: {
    en: {
      title: 'Complaint reopened',
      message: 'Complaint #{complaintNumber} has been reopened.'
    },
    mr: {
      title: 'तक्रार पुन्हा उघडली',
      message: 'तक्रार #{complaintNumber} पुन्हा उघडली गेली आहे.'
    }
  },
  ESCALATION: {
    en: {
      title: 'Complaint escalated',
      message: 'Complaint #{complaintNumber} has been escalated to higher authority.'
    },
    mr: {
      title: 'तक्रार उच्च अधिकाऱ्याकडे वर्ग',
      message: 'तक्रार #{complaintNumber} उच्च स्तरावर वर्ग करण्यात आली आहे.'
    }
  },
  SLA_WARNING: {
    en: {
      title: 'SLA deadline approaching',
      message: 'Complaint #{complaintNumber} resolution SLA is nearing breach.'
    }
    // mr is intentionally omitted to verify Marathi fallback to English
  }
};

/**
 * Validates that notification parameters contain no PII (phone numbers, coordinates, tokens/secrets).
 * Throws an Error if forbidden data is detected.
 */
export function validateNotificationParams(params: Record<string, any>): void {
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|\b[6-9]\d{9}\b/;
  const tokenRegex = /^(?:ey[A-Za-z0-9_-]{10,}|fcm_[A-Za-z0-9_-]{10,}|[A-Za-z0-9_-]{32,})$/;

  for (const [key, val] of Object.entries(params)) {
    const lowerKey = key.toLowerCase();
    if (
      lowerKey.includes('phone') ||
      lowerKey.includes('mobile') ||
      lowerKey.includes('token') ||
      lowerKey.includes('secret') ||
      lowerKey.includes('jwt') ||
      lowerKey.includes('auth') ||
      lowerKey.includes('lat') ||
      lowerKey.includes('lng') ||
      lowerKey.includes('coord')
    ) {
      throw new Error(`Notification parameters cannot contain sensitive key: ${key}`);
    }

    if (typeof val === 'string') {
      if (phoneRegex.test(val)) {
        throw new Error(`Notification parameter '${key}' contains a phone number, which is forbidden`);
      }
      if (tokenRegex.test(val) || val.includes('Bearer ') || val.startsWith('eyJ')) {
        throw new Error(`Notification parameter '${key}' contains a token or secret, which is forbidden`);
      }
    } else if (typeof val === 'number') {
      if (lowerKey.includes('lat') || lowerKey.includes('lng') || lowerKey.includes('coord')) {
        throw new Error(`Notification parameters cannot contain geographical coordinates`);
      }
    } else if (typeof val === 'object' && val !== null) {
      validateNotificationParams(val);
    }
  }
}

/**
 * Renders title and message for a notification at read time in the user's language.
 * Falls back to English if Marathi translation is missing.
 */
export function renderNotificationText(
  type: string,
  params: Record<string, any> = {},
  language: string = 'en'
): { title: string; message: string } {
  const entry = NOTIFICATION_CATALOG[type];
  if (!entry) {
    return {
      title: 'Notification',
      message: 'You have a new update.'
    };
  }

  let titleTemplate = entry.en.title;
  let messageTemplate = entry.en.message;

  if (language === 'mr' && entry.mr) {
    if (entry.mr.title) titleTemplate = entry.mr.title;
    if (entry.mr.message) messageTemplate = entry.mr.message;
  }

  const interpolate = (tpl: string) =>
    tpl.replace(/\{(\w+)\}/g, (_, key) => {
      return params[key] !== undefined ? String(params[key]) : `{${key}}`;
    });

  return {
    title: interpolate(titleTemplate),
    message: interpolate(messageTemplate)
  };
}

/**
 * Creates an in-app notification securely. Reuses notifications table with channel: IN_APP.
 * Status is set to DELIVERED so it never conflicts with outbox workers polling for PENDING push/SMS.
 */
export async function createInAppNotification(data: {
  tenantId: string;
  recipientUserId: string;
  type: string;
  params: Record<string, any>;
  entityId?: string | null;
}) {
  validateNotificationParams(data.params);

  const payload = JSON.stringify({
    params: data.params,
    entityId: data.entityId || null,
    isRead: false,
    readAt: null
  });

  return await prisma.notification.create({
    data: {
      tenantId: data.tenantId,
      recipientUserId: data.recipientUserId,
      channel: 'IN_APP',
      templateKey: data.type,
      language: 'en',
      payload,
      status: 'DELIVERED',
      sentAt: new Date()
    }
  });
}

/**
 * GET /notifications
 * List notifications for current authenticated user.
 * Renders title and message at read time in the user's current preferred language.
 */
export async function listNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = req.user!.tenantId;
    const userId = req.user!.userId;
    const unreadOnly = req.query.unreadOnly === 'true';
    const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt((req.query.limit as string) || '20', 10)));
    const skip = (page - 1) * limit;

    // Fetch user's current language preference from DB
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { language: true }
    });
    const userLang = user?.language || 'en';

    const where: any = {
      tenantId,
      recipientUserId: userId,
      channel: 'IN_APP'
    };

    if (unreadOnly) {
      where.status = { not: 'READ' };
    }

    const [rawItems, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({
        where: {
          tenantId,
          recipientUserId: userId,
          channel: 'IN_APP',
          status: { not: 'READ' }
        }
      })
    ]);

    const items = rawItems.map((n) => {
      let parsedPayload: any = {};
      try {
        parsedPayload = JSON.parse(n.payload);
      } catch {
        parsedPayload = {};
      }

      const params = parsedPayload.params || {};
      const entityId = parsedPayload.entityId || null;
      const isRead = n.status === 'READ' || parsedPayload.isRead === true;
      const readAt = parsedPayload.readAt || null;

      const rendered = renderNotificationText(n.templateKey, params, userLang);

      return {
        id: n.id,
        type: n.templateKey,
        title: rendered.title,
        message: rendered.message,
        entityId,
        isRead,
        createdAt: n.createdAt.toISOString(),
        readAt
      };
    });

    return res.status(200).json({
      items,
      unreadCount,
      total,
      page,
      limit
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /notifications/:id/read
 * Mark a single notification as read.
 */
export async function markNotificationRead(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = req.user!.tenantId;
    const userId = req.user!.userId;
    const { id } = req.params;

    const notification = await prisma.notification.findFirst({
      where: {
        id,
        tenantId,
        recipientUserId: userId,
        channel: 'IN_APP'
      }
    });

    if (!notification) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Notification not found',
        requestId: req.id
      });
    }

    let payloadObj: any = {};
    try {
      payloadObj = JSON.parse(notification.payload);
    } catch {
      payloadObj = {};
    }

    const readAt = new Date().toISOString();
    payloadObj.isRead = true;
    payloadObj.readAt = readAt;

    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: 'READ',
        payload: JSON.stringify(payloadObj)
      }
    });

    return res.status(200).json({
      success: true,
      readAt
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /notifications/read-all
 * Mark all unread notifications as read for current user.
 */
export async function markAllNotificationsRead(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = req.user!.tenantId;
    const userId = req.user!.userId;

    const unreadNotifications = await prisma.notification.findMany({
      where: {
        tenantId,
        recipientUserId: userId,
        channel: 'IN_APP',
        status: { not: 'READ' }
      }
    });

    const readAt = new Date().toISOString();

    for (const n of unreadNotifications) {
      let payloadObj: any = {};
      try {
        payloadObj = JSON.parse(n.payload);
      } catch {
        payloadObj = {};
      }
      payloadObj.isRead = true;
      payloadObj.readAt = readAt;

      await prisma.notification.update({
        where: { id: n.id },
        data: {
          status: 'READ',
          payload: JSON.stringify(payloadObj)
        }
      });
    }

    return res.status(200).json({
      success: true,
      markedCount: unreadNotifications.length
    });
  } catch (error) {
    next(error);
  }
}
