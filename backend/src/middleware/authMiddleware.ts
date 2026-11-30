import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../security/auth.js';
import { UserScope } from '../security/scope.js';
import { Role, DeviceStatus } from '@prisma/client';
import { prisma } from '../db/client.js';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      userScope?: UserScope;
    }
  }
}

// In-memory throttling map: deviceId -> last updated timestamp in ms
const lastSeenThrottleMap = new Map<string, number>();

function isPendingDeviceExempt(req: Request): boolean {
  const rawUrl = req.originalUrl || (req.baseUrl ? `${req.baseUrl}${req.path}` : req.path) || '/';
  const pathname = rawUrl.split('?')[0].replace(/\/+$/, '') || '/';

  let normalizedPath = pathname;
  if (normalizedPath.startsWith('/api/v1')) {
    normalizedPath = normalizedPath.substring(7) || '/';
  }

  const allowlist: Array<{ method: string; path: string }> = [
    { method: 'GET', path: '/devices/me' },
    { method: 'POST', path: '/auth/refresh' },
    { method: 'POST', path: '/auth/logout' }
  ];

  return allowlist.some(
    (item) =>
      req.method === item.method &&
      (pathname === item.path || pathname === `/api/v1${item.path}` || normalizedPath === item.path)
  );
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Authorization Bearer token required',
      requestId: req.id
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = verifyAccessToken(token);
    req.user = payload;

    // Check device state if a device is attached to the session
    if (payload.deviceId) {
      const device = await prisma.device.findUnique({
        where: { id: payload.deviceId },
        select: { id: true, status: true, userId: true, tenantId: true }
      });

      if (!device || device.tenantId !== payload.tenantId) {
        return res.status(401).json({
          code: 'DEVICE_NOT_FOUND',
          message: 'Device registration not found for session',
          requestId: req.id
        });
      }

      if (device.status === DeviceStatus.REVOKED) {
        return res.status(403).json({
          code: 'DEVICE_REVOKED',
          message: 'Device registration has been revoked',
          requestId: req.id
        });
      }

      if (device.status === DeviceStatus.PENDING) {
        if (!isPendingDeviceExempt(req)) {
          return res.status(403).json({
            code: 'DEVICE_PENDING_APPROVAL',
            message: 'Device registration is pending approval by ward officer or administrator',
            requestId: req.id
          });
        }
      } else {
        // Throttled lastSeenAt update (at most once per minute per device)
        const now = Date.now();
        const lastSeen = lastSeenThrottleMap.get(device.id) || 0;
        if (now - lastSeen >= 60000) {
          lastSeenThrottleMap.set(device.id, now);
          await prisma.device.update({
            where: { id: device.id },
            data: { lastSeenAt: new Date(now) }
          });
        }
      }
    }

    // Build default UserScope from payload for quick checks; handlers can enrich via DB
    req.userScope = {
      tenantId: payload.tenantId,
      userId: payload.userId,
      roles: payload.roles as Role[],
      allowedWardNodeIds: (req.headers['x-assigned-wards'] as string)?.split(',').filter(Boolean) || [],
      departmentId: (req.headers['x-department-id'] as string) || null,
      canSeeAllWardComplaints: req.headers['x-see-all-ward-complaints'] === 'true',
      isCityWide: payload.roles.includes('SUPER_ADMIN') || payload.roles.includes('COMMISSIONER')
    };

    next();
  } catch (err: any) {
    return res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Invalid or expired token',
      requestId: req.id
    });
  }
}

export function requireRoles(...allowedRoles: Role[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
        requestId: req.id
      });
    }

    const userRoles = req.user.roles as Role[];
    const hasRole = allowedRoles.some((r) => userRoles.includes(r));

    if (!hasRole && !userRoles.includes(Role.SUPER_ADMIN)) {
      if (req.params?.id && req.userScope?.tenantId) {
        try {
          await prisma.auditLog.create({
            data: {
              tenantId: req.userScope.tenantId,
              actorId: req.user.userId,
              actorRole: userRoles[0] || 'UNKNOWN',
              action: 'REJECTED_TRANSITION',
              entityType: 'COMPLAINT',
              entityId: req.params.id,
              details: JSON.stringify({
                action: req.path,
                rejectionCode: 'FORBIDDEN',
                error: `Insufficient permissions. Allowed roles: ${allowedRoles.join(', ')}`
              })
            }
          });
        } catch {
          // Ignore audit write failure in middleware
        }
      }

      return res.status(403).json({
        code: 'FORBIDDEN',
        message: `Insufficient permissions. Allowed roles: ${allowedRoles.join(', ')}`,
        requestId: req.id
      });
    }

    next();
  };
}
