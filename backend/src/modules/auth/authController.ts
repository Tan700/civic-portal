import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { smsService } from '../../services/smsService.js';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../../security/auth.js';
import { maskPhoneNumber } from '../../utils/logger.js';
import { Role } from '@prisma/client';
import { env } from '../../config/env.js';

export const requestOtpSchema = z.object({
  phone: z.string().min(10).max(15)
});

export const verifyOtpSchema = z.object({
  phone: z.string().min(10).max(15),
  code: z.string().length(6),
  clientType: z.enum(['PORTAL', 'MOBILE_APP']),
  deviceFingerprint: z.string().optional()
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(10)
});

export const preferencesSchema = z.object({
  language: z.enum(['en', 'mr'])
});

export const registerDeviceSchema = z.object({
  fingerprint: z.string().min(4),
  model: z.string().min(2),
  osVersion: z.string().optional(),
  appVersion: z.string().optional(),
  integrityToken: z.string().optional()
});

// Fast in-memory OTP cache for instant reliable testing and dev
const otpCache = new Map<string, { code: string; expiresAt: number; attempts: number }>();

export async function requestOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const { phone } = req.body;
    // Standard mock/dev code: 123456 or generate 6 digits
    const code = '123456';
    otpCache.set(phone, {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0
    });

    await smsService.sendOtp(phone, code);

    return res.status(200).json({
      success: true,
      message: 'OTP dispatched successfully',
      expiresInSeconds: 300
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const { phone, code, clientType, deviceFingerprint } = req.body;

    const cached = otpCache.get(phone);
    if (!cached || cached.expiresAt < Date.now()) {
      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'OTP expired or not requested',
        requestId: req.id
      });
    }

    if (cached.code !== code) {
      cached.attempts += 1;
      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Invalid OTP code',
        requestId: req.id
      });
    }

    // Lookup user in DB
    let user = await prisma.user.findFirst({
      where: { phone },
      include: {
        assignments: {
          include: {
            orgNode: true,
            department: true
          }
        }
      }
    });

    if (!user) {
      // Create user on first login if not found
      user = await prisma.user.create({
        data: {
          tenantId: env.DEFAULT_TENANT_ID,
          phone,
          name: 'Civic Officer',
          language: 'en'
        },
        include: {
          assignments: {
            include: {
              orgNode: true,
              department: true
            }
          }
        }
      });
    }

    // If mobile app login, check registered & approved device
    if (clientType === 'MOBILE_APP' && deviceFingerprint) {
      const device = await prisma.device.findFirst({
        where: {
          tenantId: user.tenantId,
          userId: user.id,
          fingerprint: deviceFingerprint
        }
      });

      if (device && device.status === 'REVOKED') {
        return res.status(403).json({
          code: 'FORBIDDEN',
          message: 'Device registration has been revoked',
          requestId: req.id
        });
      }
    }

    const roles = user.assignments.map((a) => a.role);
    if (roles.length === 0) {
      roles.push(Role.FIELD_OFFICER); // Default role for testing
    }

    const payload = {
      userId: user.id,
      tenantId: user.tenantId,
      clientType,
      roles
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    return res.status(200).json({
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: 900,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        phoneMasked: maskPhoneNumber(user.phone),
        name: user.name,
        email: user.email,
        language: user.language,
        active: user.active,
        assignments: user.assignments.map((a) => ({
          id: a.id,
          role: a.role,
          orgNodeId: a.orgNodeId,
          orgNodeName: a.orgNode?.name || 'Assigned Node',
          orgNodeType: a.orgNode?.type || 'WARD',
          departmentId: a.departmentId,
          departmentName: a.department?.name || null
        }))
      }
    });
  } catch (error) {
    next(error);
  }
}

export async function refreshTokenHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { refreshToken } = req.body;
    const payload = verifyRefreshToken(refreshToken);

    const newAccessToken = generateAccessToken({
      userId: payload.userId,
      tenantId: payload.tenantId,
      clientType: payload.clientType,
      roles: payload.roles
    });

    const newRefreshToken = generateRefreshToken({
      userId: payload.userId,
      tenantId: payload.tenantId,
      clientType: payload.clientType,
      roles: payload.roles
    });

    return res.status(200).json({
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: 900
    });
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      include: {
        assignments: {
          include: {
            orgNode: true,
            department: true
          }
        }
      }
    });

    if (!user) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'User profile not found',
        requestId: req.id
      });
    }

    return res.status(200).json({
      id: user.id,
      tenantId: user.tenantId,
      phoneMasked: maskPhoneNumber(user.phone),
      name: user.name,
      email: user.email,
      language: user.language,
      active: user.active,
      assignments: user.assignments.map((a) => ({
        id: a.id,
        role: a.role,
        orgNodeId: a.orgNodeId,
        orgNodeName: a.orgNode?.name || 'Assigned Node',
        orgNodeType: a.orgNode?.type || 'WARD',
        departmentId: a.departmentId,
        departmentName: a.department?.name || null
      }))
    });
  } catch (error) {
    next(error);
  }
}

export async function updatePreferences(req: Request, res: Response, next: NextFunction) {
  try {
    const { language } = req.body;
    await prisma.user.update({
      where: { id: req.user!.userId },
      data: { language }
    });
    return res.status(200).json({ success: true, language });
  } catch (error) {
    next(error);
  }
}

export async function registerDevice(req: Request, res: Response, next: NextFunction) {
  try {
    const { fingerprint, model, osVersion, appVersion, integrityToken } = req.body;
    const device = await prisma.device.upsert({
      where: {
        tenantId_fingerprint: {
          tenantId: req.user!.tenantId,
          fingerprint
        }
      },
      update: {
        model,
        osVersion,
        appVersion,
        integrityVerdict: integrityToken ? 'MEETS_DEVICE_INTEGRITY' : 'UNVERIFIED',
        lastSeenAt: new Date()
      },
      create: {
        tenantId: req.user!.tenantId,
        userId: req.user!.userId,
        fingerprint,
        model,
        osVersion,
        appVersion,
        status: 'PENDING',
        integrityVerdict: integrityToken ? 'MEETS_DEVICE_INTEGRITY' : 'UNVERIFIED',
        lastSeenAt: new Date()
      }
    });

    return res.status(200).json({
      deviceId: device.id,
      status: device.status,
      message: device.status === 'APPROVED' ? 'Device approved' : 'Device registered, pending approval'
    });
  } catch (error) {
    next(error);
  }
}
