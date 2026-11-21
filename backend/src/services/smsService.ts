import { logger } from '../utils/logger.js';

export interface SmsService {
  sendOtp(phone: string, code: string): Promise<boolean>;
}

export class StubSmsService implements SmsService {
  async sendOtp(phone: string, code: string): Promise<boolean> {
    // Development stub: log code for local testing, never in production
    if (process.env.NODE_ENV !== 'production') {
      logger.info({ msg: '[STUB SMS PROVIDER] Dispatched OTP verification code', codeLength: code.length });
    }
    return true;
  }
}

export const smsService: SmsService = new StubSmsService();
