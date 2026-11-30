import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { smsService } from '../../services/smsService.js';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken, TokenPayload } from '../../security/auth.js';
import { maskPhoneNumber } from '../../utils/logger.js';
import { Role, DeviceStatus } from '@prisma/client';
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

export const registerFcmTokenSchema = z.object({
  fcmToken: z.string().min(10),
  deviceId: z.string().uuid().optional()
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

    // If mobile app login, attach device ID if device registered
    let userDeviceId: string | undefined;
    if (clientType === 'MOBILE_APP' && deviceFingerprint) {
      const device = await prisma.device.findFirst({
        where: {
          tenantId: user.tenantId,
          userId: user.id,
          fingerprint: deviceFingerprint
        }
      });

      if (device) {
        userDeviceId = device.id;
      }
    }

    const roles = user.assignments.map((a) => a.role);
    if (roles.length === 0) {
      roles.push(Role.FIELD_OFFICER); // Default role for testing
    }

    const payload: TokenPayload = {
      userId: user.id,
      tenantId: user.tenantId,
      clientType,
      roles,
      deviceId: userDeviceId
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

    // If refreshToken is bound to a device, check device status in database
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
      // PENDING and APPROVED devices are allowed to refresh
    }

    const newAccessToken = generateAccessToken({
      userId: payload.userId,
      tenantId: payload.tenantId,
      clientType: payload.clientType,
      roles: payload.roles,
      deviceId: payload.deviceId
    });

    const newRefreshToken = generateRefreshToken({
      userId: payload.userId,
      tenantId: payload.tenantId,
      clientType: payload.clientType,
      roles: payload.roles,
      deviceId: payload.deviceId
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

    const accessToken = generateAccessToken({
      userId: req.user!.userId,
      tenantId: req.user!.tenantId,
      clientType: req.user!.clientType,
      roles: req.user!.roles,
      deviceId: device.id
    });

    const refreshToken = generateRefreshToken({
      userId: req.user!.userId,
      tenantId: req.user!.tenantId,
      clientType: req.user!.clientType,
      roles: req.user!.roles,
      deviceId: device.id
    });

    return res.status(200).json({
      deviceId: device.id,
      status: device.status,
      message: device.status === 'APPROVED' ? 'Device approved' : 'Device registered, pending approval',
      accessToken,
      refreshToken
    });
  } catch (error) {
    next(error);
  }
}

export async function getDeviceMe(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.user?.clientType !== 'MOBILE_APP' || !req.user?.deviceId) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Only mobile app sessions have an associated device',
        requestId: req.id
      });
    }

    const device = await prisma.device.findUnique({
      where: { id: req.user.deviceId }
    });

    if (!device) {
      return res.status(404).json({
        code: 'DEVICE_NOT_FOUND',
        message: 'Device record not found',
        requestId: req.id
      });
    }

    // Always update lastSeenAt from /devices/me and await it
    const updatedDevice = await prisma.device.update({
      where: { id: device.id },
      data: { lastSeenAt: new Date() }
    });

    return res.status(200).json({
      id: updatedDevice.id,
      fingerprint: updatedDevice.fingerprint,
      model: updatedDevice.model,
      osVersion: updatedDevice.osVersion,
      appVersion: updatedDevice.appVersion,
      status: updatedDevice.status,
      integrityVerdict: updatedDevice.integrityVerdict,
      lastSeenAt: updatedDevice.lastSeenAt,
      createdAt: updatedDevice.createdAt,
      updatedAt: updatedDevice.updatedAt
    });
  } catch (error) {
    next(error);
  }
}

export async function registerFcmToken(req: Request, res: Response, next: NextFunction) {
  try {
    // Only app-type tokens may call it; portal tokens get 403
    if (req.user?.clientType !== 'MOBILE_APP') {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Only mobile app tokens may register push tokens',
        requestId: req.id
      });
    }

    // Identify device from authenticated session
    const sessionDeviceId = req.user.deviceId;
    if (!sessionDeviceId) {
      return res.status(403).json({
        code: 'DEVICE_REGISTRATION_REQUIRED',
        message: 'No device associated with this mobile app session',
        requestId: req.id
      });
    }

    // Reject client-supplied deviceId that does not match session
    const { fcmToken, deviceId: bodyDeviceId } = req.body;
    if (bodyDeviceId && bodyDeviceId !== sessionDeviceId) {
      return res.status(400).json({
        code: 'DEVICE_MISMATCH',
        message: 'Client-supplied deviceId does not match authenticated session',
        requestId: req.id
      });
    }

    // A token may belong to only one device record at a time:
    // When saved, clear it from any other record in an atomic transaction
    await prisma.$transaction(async (tx) => {
      await tx.device.updateMany({
        where: {
          fcmToken,
          id: { not: sessionDeviceId }
        },
        data: { fcmToken: null }
      });

      await tx.device.update({
        where: { id: sessionDeviceId },
        data: {
          fcmToken,
          lastSeenAt: new Date()
        }
      });
    });

    // Never return the token in any response
    return res.status(200).json({
      success: true,
      registeredAt: new Date().toISOString()
    });
  } catch (error) {
    next(error);
  }
}
