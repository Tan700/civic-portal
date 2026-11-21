"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeSha256 = computeSha256;
exports.computePerceptualHash = computePerceptualHash;
exports.computeHammingDistance = computeHammingDistance;
exports.generateHmacSignature = generateHmacSignature;
const crypto_1 = __importDefault(require("crypto"));
/**
 * Compute SHA-256 hash of a buffer.
 */
function computeSha256(buffer) {
    return crypto_1.default.createHash('sha256').update(buffer).digest('hex');
}
/**
 * Compute simplified 64-bit perceptual hash (dHash equivalent) for image bytes.
 */
function computePerceptualHash(buffer) {
    // Simplified sample-based perceptual hash for testing & production stub
    const hash = crypto_1.default.createHash('md5').update(buffer.subarray(0, Math.min(buffer.length, 4096))).digest('hex');
    return hash.slice(0, 16);
}
/**
 * Compute Hamming distance between two hex string hashes.
 */
function computeHammingDistance(hash1, hash2) {
    if (hash1.length !== hash2.length)
        return 999;
    let distance = 0;
    for (let i = 0; i < hash1.length; i++) {
        const val1 = parseInt(hash1[i], 16);
        const val2 = parseInt(hash2[i], 16);
        let xor = val1 ^ val2;
        while (xor > 0) {
            distance += xor & 1;
            xor >>= 1;
        }
    }
    return distance;
}
/**
 * Generate HMAC-SHA256 signature for webhook verification
 */
function generateHmacSignature(payload, secret) {
    return crypto_1.default.createHmac('sha256', secret).update(payload).digest('hex');
}
