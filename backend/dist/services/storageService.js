"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.storageService = exports.LocalStorageService = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const env_js_1 = require("../config/env.js");
class LocalStorageService {
    uploadDir;
    constructor() {
        this.uploadDir = path_1.default.resolve(process.cwd(), env_js_1.env.STORAGE_LOCAL_DIR);
        if (!fs_1.default.existsSync(this.uploadDir)) {
            fs_1.default.mkdirSync(this.uploadDir, { recursive: true });
        }
    }
    async saveFile(buffer, originalFilename) {
        const ext = path_1.default.extname(originalFilename) || '.jpg';
        const filename = `${crypto_1.default.randomUUID()}${ext}`;
        const filePath = path_1.default.join(this.uploadDir, filename);
        await fs_1.default.promises.writeFile(filePath, buffer);
        return filename;
    }
    generateSignedUrl(storageKey, expiresInSeconds = 3600) {
        const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
        const hmac = crypto_1.default
            .createHmac('sha256', env_js_1.env.JWT_ACCESS_SECRET)
            .update(`${storageKey}:${expires}`)
            .digest('hex');
        return `/api/v1/storage/${storageKey}?expires=${expires}&sig=${hmac}`;
    }
    getFileStream(storageKey) {
        const safeKey = path_1.default.basename(storageKey);
        const filePath = path_1.default.join(this.uploadDir, safeKey);
        return fs_1.default.createReadStream(filePath);
    }
}
exports.LocalStorageService = LocalStorageService;
exports.storageService = new LocalStorageService();
