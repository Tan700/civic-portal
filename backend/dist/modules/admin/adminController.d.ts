import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
export declare const createOrgNodeSchema: z.ZodObject<{
    code: z.ZodString;
    name: z.ZodString;
    type: z.ZodString;
    parentId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    code: string;
    type: string;
    name: string;
    parentId?: string | undefined;
}, {
    code: string;
    type: string;
    name: string;
    parentId?: string | undefined;
}>;
export declare const createUserSchema: z.ZodObject<{
    phone: z.ZodString;
    name: z.ZodString;
    email: z.ZodOptional<z.ZodString>;
    language: z.ZodDefault<z.ZodEnum<["en", "mr"]>>;
}, "strip", z.ZodTypeAny, {
    phone: string;
    language: "en" | "mr";
    name: string;
    email?: string | undefined;
}, {
    phone: string;
    name: string;
    language?: "en" | "mr" | undefined;
    email?: string | undefined;
}>;
export declare const createAssignmentSchema: z.ZodObject<{
    userId: z.ZodString;
    role: z.ZodNativeEnum<{
        SUPER_ADMIN: "SUPER_ADMIN";
        COMMISSIONER: "COMMISSIONER";
        ZONE_OFFICER: "ZONE_OFFICER";
        DEPARTMENT_HEAD: "DEPARTMENT_HEAD";
        WARD_OFFICER: "WARD_OFFICER";
        FIELD_OFFICER: "FIELD_OFFICER";
        AUDITOR: "AUDITOR";
    }>;
    orgNodeId: z.ZodString;
    departmentId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    userId: string;
    role: "SUPER_ADMIN" | "COMMISSIONER" | "ZONE_OFFICER" | "DEPARTMENT_HEAD" | "WARD_OFFICER" | "FIELD_OFFICER" | "AUDITOR";
    orgNodeId: string;
    departmentId?: string | undefined;
}, {
    userId: string;
    role: "SUPER_ADMIN" | "COMMISSIONER" | "ZONE_OFFICER" | "DEPARTMENT_HEAD" | "WARD_OFFICER" | "FIELD_OFFICER" | "AUDITOR";
    orgNodeId: string;
    departmentId?: string | undefined;
}>;
export declare const createCategorySchema: z.ZodObject<{
    code: z.ZodString;
    nameEn: z.ZodString;
    nameMr: z.ZodString;
}, "strip", z.ZodTypeAny, {
    code: string;
    nameEn: string;
    nameMr: string;
}, {
    code: string;
    nameEn: string;
    nameMr: string;
}>;
export declare const createSubtypeSchema: z.ZodObject<{
    categoryId: z.ZodString;
    departmentId: z.ZodString;
    code: z.ZodString;
    nameEn: z.ZodString;
    nameMr: z.ZodString;
    priority: z.ZodEnum<["LOW", "MEDIUM", "HIGH", "CRITICAL"]>;
}, "strip", z.ZodTypeAny, {
    code: string;
    departmentId: string;
    categoryId: string;
    priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    nameEn: string;
    nameMr: string;
}, {
    code: string;
    departmentId: string;
    categoryId: string;
    priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    nameEn: string;
    nameMr: string;
}>;
export declare const createSettingChangeRequestSchema: z.ZodObject<{
    key: z.ZodString;
    proposedValue: z.ZodString;
}, "strip", z.ZodTypeAny, {
    key: string;
    proposedValue: string;
}, {
    key: string;
    proposedValue: string;
}>;
export declare const approveChangeRequestSchema: z.ZodObject<{
    decision: z.ZodEnum<["APPROVE", "REJECT"]>;
    rejectionReason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    decision: "REJECT" | "APPROVE";
    rejectionReason?: string | undefined;
}, {
    decision: "REJECT" | "APPROVE";
    rejectionReason?: string | undefined;
}>;
export declare function getOrgNodes(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function createOrgNode(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getUsers(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function createUser(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getAssignments(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function createAssignment(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getCategories(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function createCategory(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getSubtypes(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function createSubtype(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getSettings(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function createSettingChangeRequest(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function approveSettingChangeRequest(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getDevices(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function approveDevice(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function revokeDevice(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
