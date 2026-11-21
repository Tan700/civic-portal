import fs from 'fs';
export interface StorageService {
    saveFile(buffer: Buffer, originalFilename: string): Promise<string>;
    generateSignedUrl(storageKey: string, expiresInSeconds?: number): string;
    getFileStream(storageKey: string): fs.ReadStream;
}
export declare class LocalStorageService implements StorageService {
    private uploadDir;
    constructor();
    saveFile(buffer: Buffer, originalFilename: string): Promise<string>;
    generateSignedUrl(storageKey: string, expiresInSeconds?: number): string;
    getFileStream(storageKey: string): fs.ReadStream;
}
export declare const storageService: StorageService;
