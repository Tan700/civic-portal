import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Prisma Migrations Encoding and Null-Byte Check', () => {
  const migrationsDir = path.resolve(__dirname, '../prisma/migrations');

  function findMigrationFiles(dir: string): string[] {
    const results: string[] = [];
    if (!fs.existsSync(dir)) return results;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...findMigrationFiles(fullPath));
      } else if (entry.isFile() && entry.name === 'migration.sql') {
        results.push(fullPath);
      }
    }
    return results;
  }

  const migrationFiles = findMigrationFiles(migrationsDir);

  it('should find migration.sql files in backend/prisma/migrations', () => {
    expect(migrationFiles.length).toBeGreaterThan(0);
  });

  for (const filePath of migrationFiles) {
    const relativePath = path.relative(path.resolve(__dirname, '..'), filePath);

    describe(`Migration: ${relativePath}`, () => {
      const buffer = fs.readFileSync(filePath);

      it('should not contain a UTF-8 or UTF-16 Byte Order Mark (BOM)', () => {
        const hasUtf8Bom =
          buffer.length >= 3 &&
          buffer[0] === 0xef &&
          buffer[1] === 0xbb &&
          buffer[2] === 0xbf;
        const hasUtf16LeBom =
          buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe;
        const hasUtf16BeBom =
          buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff;

        expect(hasUtf8Bom, `${relativePath} contains UTF-8 BOM`).toBe(false);
        expect(hasUtf16LeBom, `${relativePath} contains UTF-16 LE BOM`).toBe(false);
        expect(hasUtf16BeBom, `${relativePath} contains UTF-16 BE BOM`).toBe(false);
      });

      it('should not contain any embedded null bytes (0x00)', () => {
        let nullByteCount = 0;
        for (let i = 0; i < buffer.length; i++) {
          if (buffer[i] === 0x00) {
            nullByteCount++;
          }
        }
        expect(nullByteCount, `${relativePath} contains ${nullByteCount} null byte(s)`).toBe(0);
      });

      it('should not contain corrupted BOM characters (0xFFFD replacement character)', () => {
        const text = buffer.toString('utf8');
        expect(text).not.toContain('\uFFFD');
      });
    });
  }
});
