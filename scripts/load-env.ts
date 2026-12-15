import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Load local overrides first, then fill remaining values from .env.
// Existing PowerShell/CI environment variables take precedence over both files.
for (const fileName of [".env.local", ".env"]) {
  const filePath = resolve(projectRoot, fileName);
  if (existsSync(filePath)) process.loadEnvFile(filePath);
}
