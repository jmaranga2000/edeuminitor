import { assertDevelopmentSeedTarget } from "./seed-safety.js";

try {
  assertDevelopmentSeedTarget();
  console.info("Development seed target validated.");
} catch (error) {
  console.error("Development seed preflight failed: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
}
