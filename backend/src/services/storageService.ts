import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env } from '../config/env.js';

export interface StorageService {
  saveFile(buffer: Buffer, originalFilename: string): Promise<string>;
  generateSignedUrl(storageKey: string, expiresInSeconds?: number): string;
  getFileStream(storageKey: string): fs.ReadStream;
}

export class LocalStorageService implements StorageService {
  private get uploadDir(): string {
    const dir = path.resolve(process.cwd(), process.env.STORAGE_LOCAL_DIR || env.STORAGE_LOCAL_DIR);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  async saveFile(buffer: Buffer, originalFilename: string): Promise<string> {
    const ext = path.extname(originalFilename) || '.jpg';
    const filename = `${crypto.randomUUID()}${ext}`;
    const filePath = path.join(this.uploadDir, filename);
    await fs.promises.writeFile(filePath, buffer);
    return filename;
  }

  generateSignedUrl(storageKey: string, expiresInSeconds: number = 3600): string {
    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const hmac = crypto
      .createHmac('sha256', env.JWT_ACCESS_SECRET)
      .update(`${storageKey}:${expires}`)
      .digest('hex');
    return `/api/v1/storage/${storageKey}?expires=${expires}&sig=${hmac}`;
  }

  getFileStream(storageKey: string): fs.ReadStream {
    const safeKey = path.basename(storageKey);
    const filePath = path.join(this.uploadDir, safeKey);
    return fs.createReadStream(filePath);
  }
}

export const storageService: StorageService = new LocalStorageService();
