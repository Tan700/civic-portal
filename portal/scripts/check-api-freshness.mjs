import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const GENERATED_FILE = path.join(ROOT, "src", "api", "generated", "schema.ts");
const CONTRACT_FILE = path.resolve(ROOT, "..", "contracts", "openapi.yaml");

if (!fs.existsSync(GENERATED_FILE)) {
  console.error(`API freshness check FAILED: ${GENERATED_FILE} does not exist. Run 'npm run api:generate'.`);
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "civic-api-check-"));
const tmpOut = path.join(tmpDir, "schema.ts");

try {
  const binName = process.platform === "win32" ? "openapi-typescript.cmd" : "openapi-typescript";
  const binPath = path.join(ROOT, "node_modules", ".bin", binName);

  execFileSync(binPath, [CONTRACT_FILE, "-o", tmpOut], {
    cwd: ROOT,
    stdio: "pipe",
    shell: process.platform === "win32"
  });

  const actual = fs.readFileSync(GENERATED_FILE, "utf8").replace(/\r\n/g, "\n");
  const expected = fs.readFileSync(tmpOut, "utf8").replace(/\r\n/g, "\n");

  if (actual !== expected) {
    console.error("API freshness check FAILED: src/api/generated/schema.ts is out of date with /contracts/openapi.yaml.");
    console.error("Run 'npm run api:generate' and include the updated schema.");
    process.exit(1);
  }

  console.log("API freshness check PASSED (src/api/generated/schema.ts matches /contracts/openapi.yaml).");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
