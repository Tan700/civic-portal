import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { prisma } from '../db/client.js';
import { env } from '../config/env.js';
import { getSetting } from '../config/settings.js';

export async function idempotencyMiddleware(req: Request, res: Response, next: NextFunction) {
  const key = req.headers['idempotency-key'] as string;
  if (!key) {
    return next();
  }

  // Explicit safety rule: do NOT apply idempotency storage to reveal-citizen-phone
  // Every reveal must write its own audit log entry and never store unmasked numbers in idempotency table.
  if (req.originalUrl.includes('reveal-citizen-phone')) {
    return next();
  }

  try {
    const tenantId = (req.headers['x-tenant-id'] as string) || req.user?.tenantId || env.DEFAULT_TENANT_ID;
    const userId = req.user?.userId || 'SYSTEM';
    
    // Hash covers HTTP method, full path including path parameters, and request body
    const method = req.method.toUpperCase();
    const fullPath = req.baseUrl ? `${req.baseUrl}${req.path}` : req.originalUrl.split('?')[0];
    const bodyStr = req.body !== undefined && req.body !== null ? JSON.stringify(req.body) : '';
    const hashInput = `${method}:${fullPath}:${bodyStr}`;
    const requestHash = crypto.createHash('sha256').update(hashInput).digest('hex');

    const timeoutSeconds = await getSetting(prisma, tenantId, 'idempotency_in_progress_timeout_seconds').catch(() => 60);

    // Check for existing idempotency key
    const existing = await prisma.idempotencyKey.findUnique({
      where: {
        tenantId_userId_endpoint_key: {
          tenantId,
          userId,
          endpoint: fullPath,
          key
        }
      }
    });

    if (existing) {
      // 1. Same key with different payload/method/endpoint
      if (existing.requestHash !== requestHash) {
        return res.status(422).json({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'Idempotency key has already been used with a different request payload',
          requestId: req.id
        });
      }

      // 2. Already completed: return saved response
      if (existing.status === 'COMPLETED') {
        const body = existing.responseBody ? JSON.parse(existing.responseBody) : {};
        return res.status(existing.responseStatus || 200).json(body);
      }

      // 3. Currently in progress
      if (existing.status === 'IN_PROGRESS') {
        const ageMs = Date.now() - existing.createdAt.getTime();
        const isAbandoned = ageMs > timeoutSeconds * 1000;

        if (isAbandoned) {
          // Abandoned key can be taken over by new request
          await prisma.idempotencyKey.delete({ where: { id: existing.id } }).catch(() => {});
        } else {
          // Wait briefly for completion
          let completed = false;
          for (let i = 0; i < 15; i++) {
            await new Promise((r) => setTimeout(r, 100));
            const recheck = await prisma.idempotencyKey.findUnique({ where: { id: existing.id } });
            if (!recheck) {
              // Action failed and cleared the key, break to allow this request to run
              break;
            }
            if (recheck.status === 'COMPLETED') {
              completed = true;
              const body = recheck.responseBody ? JSON.parse(recheck.responseBody) : {};
              return res.status(recheck.responseStatus || 200).json(body);
            }
          }

          if (!completed) {
            // Still in progress after wait -> 409 Conflict with retry hint
            return res.status(409).set('Retry-After', '2').json({
              code: 'CONCURRENT_REQUEST',
              message: 'A request with this idempotency key is currently in progress. Please retry shortly.',
              requestId: req.id
            });
          }
        }
      }
    }

    // Acquire lock by creating an IN_PROGRESS record
    let recordId: string;
    try {
      const created = await prisma.idempotencyKey.create({
        data: {
          tenantId,
          userId,
          endpoint: fullPath,
          key,
          requestHash,
          status: 'IN_PROGRESS'
        }
      });
      recordId = created.id;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        // Race condition: another request created it simultaneously
        const winner = await prisma.idempotencyKey.findUnique({
          where: {
            tenantId_userId_endpoint_key: {
              tenantId,
              userId,
              endpoint: fullPath,
              key
            }
          }
        });

        if (winner?.requestHash !== requestHash) {
          return res.status(422).json({
            code: 'IDEMPOTENCY_KEY_REUSED',
            message: 'Idempotency key has already been used with a different request payload',
            requestId: req.id
          });
        }

        if (winner?.status === 'COMPLETED') {
          const body = winner.responseBody ? JSON.parse(winner.responseBody) : {};
          return res.status(winner.responseStatus || 200).json(body);
        }

        return res.status(409).set('Retry-After', '2').json({
          code: 'CONCURRENT_REQUEST',
          message: 'A request with this idempotency key is currently in progress. Please retry shortly.',
          requestId: req.id
        });
      }
      throw err;
    }

    // Intercept response and error cleanup
    let finished = false;

    const cleanupKeyOnFailure = () => {
      if (!finished) {
        finished = true;
        prisma.idempotencyKey.delete({ where: { id: recordId } }).catch(() => {});
      }
    };

    res.on('close', () => {
      if (!res.writableEnded) {
        cleanupKeyOnFailure();
      }
    });

    const originalJson = res.json.bind(res);
    res.json = (body: any) => {
      finished = true;
      const statusCode = res.statusCode;

      (async () => {
        try {
          if (statusCode >= 200 && statusCode < 300) {
            // Success: persist response and mark COMPLETED
            await prisma.idempotencyKey.update({
              where: { id: recordId },
              data: {
                status: 'COMPLETED',
                responseStatus: statusCode,
                responseBody: JSON.stringify(body)
              }
            });
          } else {
            // Failed action (4xx / 5xx): must NOT leave a key stuck in progress forever
            await prisma.idempotencyKey.delete({
              where: { id: recordId }
            });
          }
        } catch {
          // ignore error if record was already deleted
        } finally {
          originalJson(body);
        }
      })();

      return res;
    };

    next();
  } catch (error) {
    next(error);
  }
}
