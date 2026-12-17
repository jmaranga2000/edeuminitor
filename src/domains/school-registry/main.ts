import "dotenv/config";
import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { closeMongo, connectMongo, ensureMongoIndexes } from "../../shared/database/index.js";
import { AppModule } from "./app.module.js";
import { trustedPrincipalMiddleware } from "./trusted-principal.middleware.js";

async function bootstrap(): Promise<void> {
  await connectMongo("edumonitor-school-registry-service");
  await ensureMongoIndexes();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix("v1");
  app.use(trustedPrincipalMiddleware());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4101);
  await app.listen(port, "0.0.0.0");
  app.getHttpServer().on("close", () => { void closeMongo(); });
}

void bootstrap();
