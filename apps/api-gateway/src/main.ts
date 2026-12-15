import "dotenv/config";
import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { closeMongo, connectMongo, ensureMongoIndexes } from "@edumonitor/database";
import { AppModule } from "./app.module.js";
import { GovernmentAuthService } from "./auth/government-auth.service.js";
import { gatewayAuthMiddleware } from "./auth/gateway-auth.middleware.js";

async function bootstrap(): Promise<void> {
  const mongo = await connectMongo("edumonitor-monolith");
  await ensureMongoIndexes();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix("v1");
  const trustProxy = process.env.TRUST_PROXY_HOPS;
  if (trustProxy) {
    const hops = Number(trustProxy);
    if (!Number.isSafeInteger(hops) || hops < 1 || hops > 5) throw new Error("TRUST_PROXY_HOPS must be between 1 and 5.");
    app.getHttpAdapter().getInstance().set("trust proxy", hops);
  }
  app.use(gatewayAuthMiddleware(app.get(GovernmentAuthService)));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  app.getHttpAdapter().getInstance().on("close", () => {
    void closeMongo();
  });
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, "0.0.0.0");
}

void bootstrap();

