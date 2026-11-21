import { Request, Response, NextFunction } from 'express';
import { TokenPayload } from '../security/auth.js';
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
export declare function requireAuth(req: Request, res: Response, next: NextFunction): Response<any, Record<string, any>> | undefined;
export declare function requireRoles(...allowedRoles: Role[]): (req: Request, res: Response, next: NextFunction) => Response<any, Record<string, any>> | undefined;
