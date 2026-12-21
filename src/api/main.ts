import "../scripts/load-env.js";
import { closeMongo } from "../shared/database/index.js";
import { createApiApplication } from "./create-api-application.js";

async function bootstrap(): Promise<void> {
  const app = await createApiApplication("edumonitor-monolith", "v1");
  app.enableShutdownHooks();
  app.getHttpAdapter().getInstance().on("close", () => { void closeMongo(); });
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, "0.0.0.0");
}

void bootstrap();
