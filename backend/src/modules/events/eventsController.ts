import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../db/client.js';

export async function getAuditLog(req: Request, res: Response, next: NextFunction) {
  try {
    const logs = await prisma.auditLog.findMany({
      where: { tenantId: req.userScope!.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    return res.status(200).json({
      items: logs.map((l) => ({
        id: l.id,
        actorId: l.actorId,
        actorRole: l.actorRole,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        createdAt: l.createdAt.toISOString()
      })),
      total: logs.length
    });
  } catch (error) {
    next(error);
  }
}

export function getEventsStream(req: Request, res: Response) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', message: 'SSE connection established' })}\n\n`);

  const keepAliveInterval = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 15000);
  keepAliveInterval.unref();

  req.on('close', () => {
    clearInterval(keepAliveInterval);
  });
  res.on('finish', () => {
    clearInterval(keepAliveInterval);
  });
}
