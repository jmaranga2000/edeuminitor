import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

function findProjectRoot(startDirectory: string): string {
  let directory = resolve(startDirectory);
  while (true) {
    const packagePath = resolve(directory, "package.json");
    if (existsSync(packagePath)) {
      try {
        const packageJson = JSON.parse(readFileSync(packagePath, "utf8")) as { name?: string };
        if (packageJson.name === "edumonitor-kenya" && existsSync(resolve(directory, "tsconfig.json"))) return directory;
      } catch {
        // Keep walking if an ancestor package.json is not readable JSON.
      }
    }

    const parent = dirname(directory);
    if (parent === directory) {
      throw new Error("Could not find the EduMonitor project root from " + startDirectory + ".");
    }
    directory = parent;
  }
}

const projectRoot = findProjectRoot(process.cwd());

// Load local overrides first, then fill remaining values from .env.
// Existing PowerShell/CI environment variables take precedence over both files.
for (const fileName of [".env.local", ".env"]) {
  const filePath = resolve(projectRoot, fileName);
  if (existsSync(filePath)) process.loadEnvFile(filePath);
}
