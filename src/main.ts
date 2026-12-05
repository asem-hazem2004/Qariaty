import "reflect-metadata";
import { SwaggerModule } from "@nestjs/swagger";
import { createApp, openApi } from "./application";
import { readSettings } from "./config/settings";

async function main() {
  const settings = readSettings();
  const app = await createApp(settings);
  app.enableShutdownHooks();
  SwaggerModule.setup("api/v1/docs", app, () => openApi(app), {
    ui: false,
    raw: ["json"],
    jsonDocumentUrl: "api/v1/openapi.json",
  });
  await app.listen(settings.PORT, "0.0.0.0");
  if (settings.LOG_LEVEL === "info") {
    console.log(
      JSON.stringify({
        level: "info",
        event: "server.started",
        port: settings.PORT,
      }),
    );
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      level: "error",
      event: "server.start_failed",
      reason:
        error instanceof Error &&
        error.message.startsWith("Invalid configuration:")
          ? error.message
          : "Application could not initialize",
    }),
  );
  process.exitCode = 1;
  //asd
});
