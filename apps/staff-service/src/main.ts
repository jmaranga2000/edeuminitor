import "dotenv/config";
import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { trustedPrincipalMiddleware } from "@edumonitor/auth";
import { connectMongo, ensureMongoIndexes } from "@edumonitor/database";
import { AppModule } from "./app.module.js";

async function bootstrap(): Promise<void> {
  const mongo = await connectMongo("edumonitor-staff-service");
  await ensureMongoIndexes();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix("v1");
  app.use(trustedPrincipalMiddleware(app.get("EDUMONITOR_REDIS_CLIENT"), "staff"));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  app.getHttpAdapter().getInstance().on("close", () => { void mongo.close(); });
  await app.listen(Number(process.env.PORT ?? 4106), "0.0.0.0");
}

void bootstrap();
