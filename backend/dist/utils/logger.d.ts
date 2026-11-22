import pino from 'pino';
export declare const logger: pino.Logger<never, boolean>;
/**
 * Mask phone number: e.g. "+919000000001" -> "+91 ****** 0001"
 */
export declare function maskPhoneNumber(phone: string): string;
