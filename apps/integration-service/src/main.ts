import "dotenv/config";
import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { trustedPrincipalMiddleware } from "@edumonitor/auth";
import { AppModule } from "./app.module.js";
import { closeMongo, connectMongo } from "@edumonitor/database";
import { REDIS_CLIENT } from "./trusted-principal.tokens.js";

async function bootstrap(): Promise<void> {
  await connectMongo("edumonitor-integration-service");
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix("v1");
  app.use(trustedPrincipalMiddleware(app.get(REDIS_CLIENT), "integration-service"));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4103);
  await app.listen(port, "0.0.0.0");
  app.getHttpServer().on("close", () => { void closeMongo(); });
}

void bootstrap();

