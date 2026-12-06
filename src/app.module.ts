import {
  Controller,
  DynamicModule,
  Get,
  Global,
  Inject,
  Injectable,
  Module,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { DataSource } from "typeorm";
import { ApiErrors } from "./common/http";
import { Operation } from "./common/openapi";
import { SETTINGS, Settings } from "./config/settings";
import { createDatabase, DATABASE } from "./database/database";
import { AccessGuard, Public } from "./modules/auth/access";
import {
  AccountController,
  LoginController,
} from "./modules/auth/auth.controller";
import { AuthService } from "./modules/auth/auth.service";
import { GeocodingModule } from "./modules/geocoding/geocoding.module";
import { SourceModule } from "./modules/sources/source.module";
import { childControllers } from "./modules/villages/child.controller";
import { AuditController } from "./modules/villages/audit.controller";
import { VillageSearchRepository } from "./modules/villages/search.repository";
import { TrackedStore } from "./modules/villages/tracked-store";
import { VillageController } from "./modules/villages/village.controller";

@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: DataSource) {}
  async onApplicationShutdown() {
    if (this.db.isInitialized) await this.db.destroy();
  }
}

@Global()
@Module({})
class RuntimeModule {
  static register(settings: Settings, connect: boolean): DynamicModule {
    return {
      module: RuntimeModule,
      providers: [
        { provide: SETTINGS, useValue: settings },
        {
          provide: DATABASE,
          useFactory: async () => {
            const db = createDatabase(settings);
            return connect ? db.initialize() : db;
          },
        },
        DatabaseLifecycle,
      ],
      exports: [SETTINGS, DATABASE],
    };
  }
}

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [SETTINGS],
      useFactory: (settings: Settings) => ({
        secret: settings.JWT_SECRET,
        signOptions: {
          algorithm: "HS256",
          expiresIn: settings.JWT_TTL_SECONDS,
          audience: "qaryati-api",
          issuer: "qaryati",
        },
        verifyOptions: {
          algorithms: ["HS256"],
          audience: "qaryati-api",
          issuer: "qaryati",
        },
      }),
    }),
  ],
  controllers: [LoginController, AccountController],
  providers: [AuthService],
  exports: [AuthService],
})
class AuthModule {}

@Module({
  controllers: [VillageController, AuditController, ...childControllers],
  providers: [VillageSearchRepository, TrackedStore],
})
class VillageModule {}

@ApiTags("Health")
@Controller("health")
class HealthController {
  constructor(@Inject(DATABASE) private readonly db: DataSource) {}

  @Public()
  @Get()
  @Operation("Check database readiness", "Public")
  @ApiOkResponse({
    schema: {
      type: "object",
      properties: { status: { type: "string", example: "ok" } },
      required: ["status"],
    },
  })
  @ApiErrors(429, 503)
  async health() {
    try {
      await this.db.query("SELECT 1");
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}

@Module({})
export class AppModule {
  static register(settings: Settings, connect = true): DynamicModule {
    return {
      module: AppModule,
      imports: [
        RuntimeModule.register(settings, connect),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: settings.RATE_LIMIT }]),
        AuthModule,
        VillageModule,
        SourceModule,
        GeocodingModule,
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AccessGuard },
      ],
    };
  }
}
