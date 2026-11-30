import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { prisma } from '../../db/client.js';
import { ComplaintStatus, Priority } from '@prisma/client';
import {
  CLIENT_CONFIG_KEY_MAP,
  DEFAULT_TBD_SETTINGS,
  getHoldReasons,
  getCannotResolveReasons,
  getClosureReasons,
  getReopenReasons
} from '../../config/settings.js';

// In-memory rate limiting map for /branding
// Note: In-memory counter resets on process restart. Behind a reverse proxy, Express trust proxy is required.
interface RateLimitRecord {
  count: number;
  resetTime: number;
}
const brandingRateLimits = new Map<string, RateLimitRecord>();

function checkBrandingRateLimit(ip: string): boolean {
  const windowMs = parseInt(process.env.BRANDING_RATE_LIMIT_WINDOW_MS || '60000', 10);
  const maxRequests = parseInt(process.env.BRANDING_RATE_LIMIT_MAX || '60', 10);
  const now = Date.now();

  const record = brandingRateLimits.get(ip);
  if (!record || now > record.resetTime) {
    brandingRateLimits.set(ip, { count: 1, resetTime: now + windowMs });
    return true;
  }

  if (record.count >= maxRequests) {
    return false;
  }

  record.count += 1;
  return true;
}

export function resetBrandingRateLimits(): void {
  brandingRateLimits.clear();
}

/**
 * GET /config/client
 * Returns client runtime configuration and threshold settings.
 * Only returns whitelisted keys specified in CLIENT_CONFIG_KEY_MAP.
 */
export async function getClientConfig(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = req.user?.tenantId || 'tenant_default_neelanchal';

    // Fetch tenant-specific settings from DB
    const dbSettings = await prisma.configSetting.findMany({
      where: { tenantId }
    });

    const settingsMap = new Map<string, any>();
    for (const s of dbSettings) {
      try {
        settingsMap.set(s.key, JSON.parse(s.value));
      } catch {
        settingsMap.set(s.key, s.value);
      }
    }

    // Build configuration response using strictly whitelisted keys
    const config: Record<string, any> = {};
    for (const [camelKey, snakeKey] of Object.entries(CLIENT_CONFIG_KEY_MAP)) {
      if (settingsMap.has(snakeKey)) {
        config[camelKey] = settingsMap.get(snakeKey);
      } else if (snakeKey in DEFAULT_TBD_SETTINGS) {
        config[camelKey] = (DEFAULT_TBD_SETTINGS as any)[snakeKey];
      }
    }

    // Generate ETag for HTTP caching
    const serialized = JSON.stringify(config);
    const etag = `"${crypto.createHash('sha256').update(serialized).digest('hex')}"`;

    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=60');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    return res.status(200).json(config);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /reference-data
 * Returns system reference data catalogues and configured reason lists.
 */
export async function getReferenceData(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = req.user?.tenantId || 'tenant_default_neelanchal';

    const [categories, subtypes, departments, holdReasons, cannotResolveReasons, closureReasons, reopenReasons] =
      await Promise.all([
        prisma.category.findMany({
          where: { tenantId, active: true },
          orderBy: { nameEn: 'asc' }
        }),
        prisma.subtype.findMany({
          where: { tenantId, active: true },
          orderBy: { nameEn: 'asc' }
        }),
        prisma.department.findMany({
          where: { tenantId, active: true },
          orderBy: { name: 'asc' }
        }),
        getHoldReasons(prisma, tenantId),
        getCannotResolveReasons(prisma, tenantId),
        getClosureReasons(prisma, tenantId),
        getReopenReasons(prisma, tenantId)
      ]);

    const referenceData = {
      categories,
      subtypes,
      departments,
      statuses: Object.values(ComplaintStatus),
      priorities: Object.values(Priority),
      holdReasons,
      cannotResolveReasons,
      closureReasons,
      reopenReasons
    };

    const serialized = JSON.stringify(referenceData);
    const etag = `"${crypto.createHash('sha256').update(serialized).digest('hex')}"`;

    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=60');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    return res.status(200).json(referenceData);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /branding
 * Public unauthenticated branding and visual identity endpoint.
 * Protected by in-memory rate limiting. Uses neutral placeholder branding only.
 */
export async function getBranding(req: Request, res: Response, next: NextFunction) {
  try {
    // Client IP from Express (trust proxy enabled)
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

    if (!checkBrandingRateLimit(clientIp)) {
      return res.status(429).json({
        code: 'TOO_MANY_REQUESTS',
        message: 'Rate limit exceeded for branding endpoint. Please try again later.',
        requestId: req.id
      });
    }

    // Neutral placeholder branding - no real logo, emblem, or corporation name
    const branding = {
      corporationNameEn: 'Municipal Civic Corporation',
      corporationNameMr: 'महानगरपालिका नागरी सेवा',
      portalTitleEn: 'Civic Operations Portal',
      portalTitleMr: 'नागरी तक्रार निवारण पोर्टल',
      logoUrl: '/branding/logo-placeholder.svg',
      primaryColor: '#12355B',
      themeTokens: {
        bg: '#F8FAFC',
        surface: '#FFFFFF',
        textPrimary: '#0F172A',
        textSecondary: '#64748B',
        border: '#E2E8F0'
      }
    };

    const serialized = JSON.stringify(branding);
    const etag = `"${crypto.createHash('sha256').update(serialized).digest('hex')}"`;

    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=300');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    return res.status(200).json(branding);
  } catch (error) {
    next(error);
  }
}
