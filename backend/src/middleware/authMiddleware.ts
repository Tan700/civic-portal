import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../security/auth.js';
import { UserScope } from '../security/scope.js';
import { Role } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      userScope?: UserScope;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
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
  return (req: Request, res: Response, next: NextFunction) => {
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
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: `Insufficient permissions. Allowed roles: ${allowedRoles.join(', ')}`,
        requestId: req.id
      });
    }

    next();
  };
}
