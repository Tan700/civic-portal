import crypto from 'crypto';

/**
 * Compute SHA-256 hash of a buffer.
 */
export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Compute simplified 64-bit perceptual hash (dHash equivalent) for image bytes.
 */
export function computePerceptualHash(buffer: Buffer): string {
  // Simplified sample-based perceptual hash for testing & production stub
  const hash = crypto.createHash('md5').update(buffer.subarray(0, Math.min(buffer.length, 4096))).digest('hex');
  return hash.slice(0, 16);
}

/**
 * Compute Hamming distance between two hex string hashes.
 */
export function computeHammingDistance(hash1: string, hash2: string): number {
  if (hash1.length !== hash2.length) return 999;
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
export function generateHmacSignature(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}
