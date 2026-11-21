/**
 * Compute SHA-256 hash of a buffer.
 */
export declare function computeSha256(buffer: Buffer): string;
/**
 * Compute simplified 64-bit perceptual hash (dHash equivalent) for image bytes.
 */
export declare function computePerceptualHash(buffer: Buffer): string;
/**
 * Compute Hamming distance between two hex string hashes.
 */
export declare function computeHammingDistance(hash1: string, hash2: string): number;
/**
 * Generate HMAC-SHA256 signature for webhook verification
 */
export declare function generateHmacSignature(payload: string, secret: string): string;
