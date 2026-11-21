export interface SmsService {
    sendOtp(phone: string, code: string): Promise<boolean>;
}
export declare class StubSmsService implements SmsService {
    sendOtp(phone: string, code: string): Promise<boolean>;
}
export declare const smsService: SmsService;
