import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ComplaintStatus } from '@prisma/client';
export declare const listComplaintsSchema: z.ZodObject<{
    wardNodeId: z.ZodOptional<z.ZodString>;
    categoryId: z.ZodOptional<z.ZodString>;
    subtypeId: z.ZodOptional<z.ZodString>;
    status: z.ZodOptional<z.ZodNativeEnum<{
        SUBMITTED: "SUBMITTED";
        SEEN: "SEEN";
        ASSIGNED: "ASSIGNED";
        IN_PROGRESS: "IN_PROGRESS";
        RESOLVED_PENDING_APPROVAL: "RESOLVED_PENDING_APPROVAL";
        RESOLVED: "RESOLVED";
        ON_HOLD: "ON_HOLD";
        REOPENED: "REOPENED";
        REJECTED: "REJECTED";
        CLOSED_FAKE: "CLOSED_FAKE";
        CLOSED_DUPLICATE: "CLOSED_DUPLICATE";
        CLOSED_NOT_IN_JURISDICTION: "CLOSED_NOT_IN_JURISDICTION";
    }>>;
    slaState: z.ZodOptional<z.ZodEnum<["ON_TIME", "NEAR_BREACH", "BREACHED", "ESCALATED"]>>;
    priority: z.ZodOptional<z.ZodNativeEnum<{
        LOW: "LOW";
        MEDIUM: "MEDIUM";
        HIGH: "HIGH";
        CRITICAL: "CRITICAL";
    }>>;
    assigneeId: z.ZodOptional<z.ZodString>;
    startDate: z.ZodOptional<z.ZodString>;
    endDate: z.ZodOptional<z.ZodString>;
    search: z.ZodOptional<z.ZodString>;
    page: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    page: number;
    limit: number;
    status?: "SUBMITTED" | "SEEN" | "ASSIGNED" | "IN_PROGRESS" | "RESOLVED_PENDING_APPROVAL" | "RESOLVED" | "ON_HOLD" | "REOPENED" | "REJECTED" | "CLOSED_FAKE" | "CLOSED_DUPLICATE" | "CLOSED_NOT_IN_JURISDICTION" | undefined;
    search?: string | undefined;
    wardNodeId?: string | undefined;
    categoryId?: string | undefined;
    subtypeId?: string | undefined;
    slaState?: "ON_TIME" | "NEAR_BREACH" | "BREACHED" | "ESCALATED" | undefined;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | undefined;
    assigneeId?: string | undefined;
    startDate?: string | undefined;
    endDate?: string | undefined;
}, {
    status?: "SUBMITTED" | "SEEN" | "ASSIGNED" | "IN_PROGRESS" | "RESOLVED_PENDING_APPROVAL" | "RESOLVED" | "ON_HOLD" | "REOPENED" | "REJECTED" | "CLOSED_FAKE" | "CLOSED_DUPLICATE" | "CLOSED_NOT_IN_JURISDICTION" | undefined;
    search?: string | undefined;
    wardNodeId?: string | undefined;
    categoryId?: string | undefined;
    subtypeId?: string | undefined;
    slaState?: "ON_TIME" | "NEAR_BREACH" | "BREACHED" | "ESCALATED" | undefined;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | undefined;
    assigneeId?: string | undefined;
    startDate?: string | undefined;
    endDate?: string | undefined;
    page?: number | undefined;
    limit?: number | undefined;
}>;
export declare const complaintIdParamSchema: z.ZodObject<{
    id: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
}, {
    id: string;
}>;
export declare const assignSchema: z.ZodObject<{
    assigneeId: z.ZodString;
    notes: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    assigneeId: string;
    notes?: string | undefined;
}, {
    assigneeId: string;
    notes?: string | undefined;
}>;
export declare const checkinSchema: z.ZodObject<{
    latitude: z.ZodNumber;
    longitude: z.ZodNumber;
    accuracy: z.ZodNumber;
    mockLocationFlag: z.ZodDefault<z.ZodBoolean>;
    deviceIntegrityToken: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    latitude: number;
    longitude: number;
    accuracy: number;
    mockLocationFlag: boolean;
    deviceIntegrityToken?: string | undefined;
}, {
    latitude: number;
    longitude: number;
    accuracy: number;
    mockLocationFlag?: boolean | undefined;
    deviceIntegrityToken?: string | undefined;
}>;
export declare const resolveSchema: z.ZodObject<{
    beforeAttachmentId: z.ZodString;
    afterAttachmentId: z.ZodString;
    resolutionNote: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    beforeAttachmentId: string;
    afterAttachmentId: string;
    resolutionNote?: string | undefined;
}, {
    beforeAttachmentId: string;
    afterAttachmentId: string;
    resolutionNote?: string | undefined;
}>;
export declare const cannotResolveSchema: z.ZodObject<{
    reason: z.ZodString;
    attachmentId: z.ZodOptional<z.ZodString>;
    note: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    reason: string;
    attachmentId?: string | undefined;
    note?: string | undefined;
}, {
    reason: string;
    attachmentId?: string | undefined;
    note?: string | undefined;
}>;
export declare const reviewSchema: z.ZodObject<{
    action: z.ZodEnum<["APPROVE", "REJECT"]>;
    rejectionReason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    action: "REJECT" | "APPROVE";
    rejectionReason?: string | undefined;
}, {
    action: "REJECT" | "APPROVE";
    rejectionReason?: string | undefined;
}>;
export declare const forwardSchema: z.ZodObject<{
    targetWardNodeId: z.ZodString;
    reason: z.ZodString;
}, "strip", z.ZodTypeAny, {
    reason: string;
    targetWardNodeId: string;
}, {
    reason: string;
    targetWardNodeId: string;
}>;
export declare const forwardRespondSchema: z.ZodObject<{
    action: z.ZodEnum<["ACCEPT", "REJECT_TO_ZONE"]>;
    reason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    action: "ACCEPT" | "REJECT_TO_ZONE";
    reason?: string | undefined;
}, {
    action: "ACCEPT" | "REJECT_TO_ZONE";
    reason?: string | undefined;
}>;
export declare const holdSchema: z.ZodObject<{
    reason: z.ZodString;
    expectedResumeDate: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    reason: string;
    expectedResumeDate?: string | undefined;
}, {
    reason: string;
    expectedResumeDate?: string | undefined;
}>;
export declare const closeSchema: z.ZodObject<{
    closureType: z.ZodEnum<["CLOSED_FAKE", "CLOSED_DUPLICATE", "CLOSED_NOT_IN_JURISDICTION"]>;
    reason: z.ZodString;
    duplicateOfComplaintId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    reason: string;
    closureType: "CLOSED_FAKE" | "CLOSED_DUPLICATE" | "CLOSED_NOT_IN_JURISDICTION";
    duplicateOfComplaintId?: string | undefined;
}, {
    reason: string;
    closureType: "CLOSED_FAKE" | "CLOSED_DUPLICATE" | "CLOSED_NOT_IN_JURISDICTION";
    duplicateOfComplaintId?: string | undefined;
}>;
export declare const closeApproveSchema: z.ZodObject<{
    decision: z.ZodEnum<["APPROVE", "REJECT"]>;
    note: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    decision: "REJECT" | "APPROVE";
    note?: string | undefined;
}, {
    decision: "REJECT" | "APPROVE";
    note?: string | undefined;
}>;
export declare const reopenSchema: z.ZodObject<{
    reason: z.ZodString;
}, "strip", z.ZodTypeAny, {
    reason: string;
}, {
    reason: string;
}>;
export declare const escalateSchema: z.ZodObject<{
    targetRole: z.ZodNativeEnum<{
        SUPER_ADMIN: "SUPER_ADMIN";
        COMMISSIONER: "COMMISSIONER";
        ZONE_OFFICER: "ZONE_OFFICER";
        DEPARTMENT_HEAD: "DEPARTMENT_HEAD";
        WARD_OFFICER: "WARD_OFFICER";
        FIELD_OFFICER: "FIELD_OFFICER";
        AUDITOR: "AUDITOR";
    }>;
    reason: z.ZodString;
}, "strip", z.ZodTypeAny, {
    reason: string;
    targetRole: "SUPER_ADMIN" | "COMMISSIONER" | "ZONE_OFFICER" | "DEPARTMENT_HEAD" | "WARD_OFFICER" | "FIELD_OFFICER" | "AUDITOR";
}, {
    reason: string;
    targetRole: "SUPER_ADMIN" | "COMMISSIONER" | "ZONE_OFFICER" | "DEPARTMENT_HEAD" | "WARD_OFFICER" | "FIELD_OFFICER" | "AUDITOR";
}>;
export declare const revealCitizenPhoneSchema: z.ZodObject<{
    reason: z.ZodString;
}, "strip", z.ZodTypeAny, {
    reason: string;
}, {
    reason: string;
}>;
export declare function computeAllowedActions(complaint: {
    currentStatus: ComplaintStatus;
    wardNodeId: string;
    currentOwnerId?: string | null;
    events?: Array<{
        actorId?: string | null;
        action?: string;
    }>;
}, user: {
    userId: string;
    roles: string[];
}, userScope: {
    isCityWide: boolean;
    allowedWardNodeIds: string[];
}): string[];
export declare function listComplaints(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getComplaintById(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getTimeline(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getEvidence(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function markSeen(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function assignComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function selfAcceptComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function checkin(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function resolveComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function cannotResolve(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function reviewResolution(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function forwardComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function holdComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function resumeComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function closeComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function reopenComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function uploadEvidence(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function revealCitizenPhone(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
