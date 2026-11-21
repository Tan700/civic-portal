import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
export declare const requestOtpSchema: z.ZodObject<{
    phone: z.ZodString;
}, "strip", z.ZodTypeAny, {
    phone: string;
}, {
    phone: string;
}>;
export declare const verifyOtpSchema: z.ZodObject<{
    phone: z.ZodString;
    code: z.ZodString;
    clientType: z.ZodEnum<["PORTAL", "MOBILE_APP"]>;
    deviceFingerprint: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    code: string;
    phone: string;
    clientType: "PORTAL" | "MOBILE_APP";
    deviceFingerprint?: string | undefined;
}, {
    code: string;
    phone: string;
    clientType: "PORTAL" | "MOBILE_APP";
    deviceFingerprint?: string | undefined;
}>;
export declare const refreshSchema: z.ZodObject<{
    refreshToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    refreshToken: string;
}, {
    refreshToken: string;
}>;
export declare const preferencesSchema: z.ZodObject<{
    language: z.ZodEnum<["en", "mr"]>;
}, "strip", z.ZodTypeAny, {
    language: "en" | "mr";
}, {
    language: "en" | "mr";
}>;
export declare const registerDeviceSchema: z.ZodObject<{
    fingerprint: z.ZodString;
    model: z.ZodString;
    osVersion: z.ZodOptional<z.ZodString>;
    appVersion: z.ZodOptional<z.ZodString>;
    integrityToken: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    model: string;
    fingerprint: string;
    osVersion?: string | undefined;
    appVersion?: string | undefined;
    integrityToken?: string | undefined;
}, {
    model: string;
    fingerprint: string;
    osVersion?: string | undefined;
    appVersion?: string | undefined;
    integrityToken?: string | undefined;
}>;
export declare function requestOtp(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function verifyOtp(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function refreshTokenHandler(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function logout(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function getMe(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function updatePreferences(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function registerDevice(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
