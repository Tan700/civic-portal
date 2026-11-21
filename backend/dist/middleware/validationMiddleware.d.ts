import { Request, Response, NextFunction } from 'express';
import { AnyZodObject } from 'zod';
export declare function validateRequest(schemas: {
    body?: AnyZodObject;
    query?: AnyZodObject;
    params?: AnyZodObject;
}): (req: Request, _res: Response, next: NextFunction) => Promise<void>;
