import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
export declare const createReportSchema: z.ZodObject<{
    type: z.ZodEnum<["SLA_SUMMARY", "WARD_PERFORMANCE", "AUDIT_LOG"]>;
    scopeType: z.ZodDefault<z.ZodEnum<["ALL", "ZONE", "WARD", "DEPARTMENT"]>>;
    scopeId: z.ZodOptional<z.ZodString>;
    dateRangeStart: z.ZodOptional<z.ZodString>;
    dateRangeEnd: z.ZodOptional<z.ZodString>;
    language: z.ZodDefault<z.ZodEnum<["en", "mr"]>>;
    format: z.ZodEnum<["PDF", "EXCEL"]>;
}, "strip", z.ZodTypeAny, {
    type: "SLA_SUMMARY" | "WARD_PERFORMANCE" | "AUDIT_LOG";
    language: "en" | "mr";
    scopeType: "WARD" | "ALL" | "ZONE" | "DEPARTMENT";
    format: "PDF" | "EXCEL";
    scopeId?: string | undefined;
    dateRangeStart?: string | undefined;
    dateRangeEnd?: string | undefined;
}, {
    type: "SLA_SUMMARY" | "WARD_PERFORMANCE" | "AUDIT_LOG";
    format: "PDF" | "EXCEL";
    language?: "en" | "mr" | undefined;
    scopeType?: "WARD" | "ALL" | "ZONE" | "DEPARTMENT" | undefined;
    scopeId?: string | undefined;
    dateRangeStart?: string | undefined;
    dateRangeEnd?: string | undefined;
}>;
export declare function createReport(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getReportStatus(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function downloadReport(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
