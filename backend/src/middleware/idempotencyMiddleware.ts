import { Request, Response, NextFunction } from 'express';

// In-memory idempotency cache for fast execution
const idempotencyStore = new Map<string, { statusCode: number; body: any; expiresAt: number }>();

export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction) {
  const key = req.headers['idempotency-key'] as string;
  if (!key) {
    return next();
  }

  const cached = idempotencyStore.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return res.status(cached.statusCode).json(cached.body);
  }

  const originalJson = res.json.bind(res);
  res.json = (body: any) => {
    idempotencyStore.set(key, {
      statusCode: res.statusCode,
      body,
      expiresAt: Date.now() + 24 * 3600 * 1000 // 24 hours
    });
    return originalJson(body);
  };

  next();
}
