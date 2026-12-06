import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const ALLOWLIST_FILES = new Set([
  path.normalize(path.join(SRC_DIR, "styles", "tokens.css")),
  path.normalize(path.join(SRC_DIR, "api", "generated", "schema.ts"))
]);

const CHECK_EXTENSIONS = new Set([".ts", ".tsx", ".css", ".scss", ".mjs", ".js"]);
const COLOR_PATTERN = /(?:#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\brgba?\s*\(|\bhsla?\s*\()/g;

const violations = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.normalize(path.join(dir, entry.name));
    if (entry.isDirectory()) {
      walk(fullPath);
      continue;
    }
    if (!CHECK_EXTENSIONS.has(path.extname(entry.name))) continue;
    if (ALLOWLIST_FILES.has(fullPath)) continue;

    const content = fs.readFileSync(fullPath, "utf8");
    const lines = content.split(/\r?\n/);
    lines.forEach((line, index) => {
      const matches = line.match(COLOR_PATTERN);
      if (matches) {
        violations.push({
          file: path.relative(ROOT, fullPath),
          line: index + 1,
          matches: matches.join(", "),
          snippet: line.trim()
        });
      }
    });
  }
}

walk(SRC_DIR);

if (violations.length > 0) {
  console.error("Raw colour literal check FAILED. Only src/styles/tokens.css may define raw hex/rgb/hsl colours:");
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} [${v.matches}] -> ${v.snippet}`);
  }
  process.exit(1);
}

console.log("Raw colour literal check PASSED (0 violations outside src/styles/tokens.css).");
