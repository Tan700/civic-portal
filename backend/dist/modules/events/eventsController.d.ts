import { Request, Response, NextFunction } from 'express';
export declare function getAuditLog(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getEventsStream(req: Request, res: Response): void;
