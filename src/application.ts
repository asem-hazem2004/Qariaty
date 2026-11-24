import { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { configureHttp } from "./common/http";
import { Settings } from "./config/settings";

export function openApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Qaryati API")
    .setDescription(
      "Palestinian Villages Knowledge Platform. POST /api/v1/auth/login for an access token. Send it as Authorization: Bearer <accessToken> on protected operations.",
    )
    .setVersion("1.0.0")
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}

export async function createApp(
  settings: Settings,
  connect = true,
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(settings, connect), {
    logger: false,
    abortOnError: false,
  });
  configureHttp(app, settings);
  app.use(
    (req: { loginRateLimit: number }, _res: unknown, next: () => void) => {
      req.loginRateLimit = settings.LOGIN_RATE_LIMIT;
      next();
    },
  );
  return app;
}
