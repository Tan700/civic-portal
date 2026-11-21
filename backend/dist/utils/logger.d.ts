import pino from 'pino';
export declare const logger: pino.Logger<never, boolean>;
/**
 * Mask phone number: e.g. "+919820123456" -> "+91 ****** 3456"
 */
export declare function maskPhoneNumber(phone: string): string;
