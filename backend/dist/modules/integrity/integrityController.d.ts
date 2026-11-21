import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
export declare const resolveFlagSchema: z.ZodObject<{
    status: z.ZodEnum<["CONFIRMED", "DISMISSED", "AUDIT_REQUESTED"]>;
    note: z.ZodString;
}, "strip", z.ZodTypeAny, {
    status: "CONFIRMED" | "DISMISSED" | "AUDIT_REQUESTED";
    note: string;
}, {
    status: "CONFIRMED" | "DISMISSED" | "AUDIT_REQUESTED";
    note: string;
}>;
export declare const auditResultSchema: z.ZodObject<{
    result: z.ZodEnum<["PASS", "FAIL"]>;
    notes: z.ZodString;
    auditPhotoKey: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    result: "PASS" | "FAIL";
    notes: string;
    auditPhotoKey?: string | undefined;
}, {
    result: "PASS" | "FAIL";
    notes: string;
    auditPhotoKey?: string | undefined;
}>;
export declare function listFlags(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getFlagById(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function resolveFlag(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function listAudits(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function recordAuditResult(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
