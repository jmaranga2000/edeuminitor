import "dotenv/config";
import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { REDIS_CLIENT } from "./trusted-principal.tokens.js";
import { trustedPrincipalMiddleware } from "./trusted-principal.middleware.js";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix("v1");
  app.use(trustedPrincipalMiddleware(app.get(REDIS_CLIENT)));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4102);
  await app.listen(port, "0.0.0.0");
}

void bootstrap();

