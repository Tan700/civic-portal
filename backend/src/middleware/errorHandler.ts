import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logger } from '../utils/logger.js';
import { TransitionError } from '../services/transitionValidator.js';

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.id || 'unknown';

  if (err instanceof ZodError) {
    return res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request input parameters or payload',
      requestId,
      details: err.flatten()
    });
  }

  if (err instanceof TransitionError) {
    return res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
      requestId
    });
  }

  const message = err.message || 'Internal server error';

  if (message.startsWith('FORBIDDEN') || message.includes('Forbidden') || message.includes('SEPARATION_OF_DUTIES')) {
    return res.status(403).json({
      code: 'FORBIDDEN',
      message,
      requestId
    });
  }

  if (message.startsWith('NOT_FOUND') || message.includes('not found')) {
    return res.status(404).json({
      code: 'NOT_FOUND',
      message,
      requestId
    });
  }

  if (message.startsWith('UNAUTHORIZED') || message.includes('jwt') || message.includes('token')) {
    return res.status(401).json({
      code: 'UNAUTHORIZED',
      message,
      requestId
    });
  }

  logger.error({
    requestId,
    error: message,
    stack: err.stack
  });

  return res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'An unexpected internal error occurred',
    requestId
  });
}
