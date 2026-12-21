import "reflect-metadata";
import { ValidationPipe, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { connectMongo, ensureMongoIndexes } from "../shared/database/index.js";
import { AppModule } from "./app.module.js";
import { GovernmentAuthService } from "./auth/government-auth.service.js";
import { gatewayAuthMiddleware } from "./auth/gateway-auth.middleware.js";

export async function createApiApplication(
  applicationName: string,
  globalPrefix: string,
): Promise<INestApplication> {
  await connectMongo(applicationName);
  await ensureMongoIndexes();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix(globalPrefix);

  const trustProxy = process.env.TRUST_PROXY_HOPS;
  if (trustProxy) {
    const hops = Number(trustProxy);
    if (!Number.isSafeInteger(hops) || hops < 1 || hops > 5) {
      throw new Error("TRUST_PROXY_HOPS must be between 1 and 5.");
    }
    app.getHttpAdapter().getInstance().set("trust proxy", hops);
  }

  app.use(gatewayAuthMiddleware(app.get(GovernmentAuthService)));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  return app;
}
