import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
export declare const botComplaintSchema: z.ZodObject<{
    citizenPhone: z.ZodString;
    citizenReference: z.ZodOptional<z.ZodString>;
    categoryCode: z.ZodString;
    subtypeCode: z.ZodString;
    description: z.ZodString;
    addressText: z.ZodString;
    landmark: z.ZodOptional<z.ZodString>;
    latitude: z.ZodNumber;
    longitude: z.ZodNumber;
    accuracy: z.ZodOptional<z.ZodNumber>;
    wardNodeId: z.ZodString;
    citizenPhotoUrl: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    description: string;
    wardNodeId: string;
    latitude: number;
    longitude: number;
    addressText: string;
    citizenPhone: string;
    categoryCode: string;
    subtypeCode: string;
    accuracy?: number | undefined;
    citizenReference?: string | undefined;
    landmark?: string | undefined;
    citizenPhotoUrl?: string | undefined;
}, {
    description: string;
    wardNodeId: string;
    latitude: number;
    longitude: number;
    addressText: string;
    citizenPhone: string;
    categoryCode: string;
    subtypeCode: string;
    accuracy?: number | undefined;
    citizenReference?: string | undefined;
    landmark?: string | undefined;
    citizenPhotoUrl?: string | undefined;
}>;
export declare const messageStatusSchema: z.ZodObject<{
    whatsappMessageId: z.ZodString;
    status: z.ZodEnum<["SENT", "DELIVERED", "READ", "FAILED"]>;
    timestamp: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    status: "SENT" | "DELIVERED" | "READ" | "FAILED";
    whatsappMessageId: string;
    timestamp?: string | undefined;
}, {
    status: "SENT" | "DELIVERED" | "READ" | "FAILED";
    whatsappMessageId: string;
    timestamp?: string | undefined;
}>;
export declare const citizenConfirmationSchema: z.ZodObject<{
    complaintId: z.ZodString;
    fixed: z.ZodBoolean;
    comment: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    fixed: boolean;
    complaintId: string;
    comment?: string | undefined;
}, {
    fixed: boolean;
    complaintId: string;
    comment?: string | undefined;
}>;
export declare function createBotComplaint(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function recordMessageStatus(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function recordCitizenConfirmation(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
