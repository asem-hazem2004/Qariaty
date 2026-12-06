import {
  applyDecorators,
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
  INestApplication,
  ValidationPipe,
} from "@nestjs/common";
import { ApiProperty, ApiPropertyOptional, ApiResponse } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsInt, IsOptional, Max, Min, ValidateIf } from "class-validator";
import { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { Settings } from "../config/settings";
import { writeLog } from "./logging";

export class PageQuery {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 10000 })
  @Transform(({ value }) =>
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Transform(({ value }) =>
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export const offset = (query: PageQuery) => (query.page - 1) * query.limit;
export const pageOf = <T>(
  items: T[],
  total: number,
  query: PageQuery,
): Page<T> => ({ items, page: query.page, limit: query.limit, total });

export const Trim = () =>
  Transform(({ value }) => {
    if (typeof value !== "string") return value;
    if (value.includes("\u0000"))
      throw new BadRequestException(
        "Text fields cannot contain NUL characters",
      );
    return value.trim();
  });
export const WhenProvided = () =>
  ValidateIf((_object, value) => value !== undefined);

export class ErrorBody {
  @ApiProperty({ example: 400 }) statusCode!: number;
  @ApiProperty({ example: "BAD_REQUEST" }) code!: string;
  @ApiProperty({ example: "Request failed validation" }) message!: string;
  @ApiPropertyOptional({ type: [String], example: ["nameAr must be a string"] })
  details?: string[];
  @ApiProperty({ format: "uuid" }) requestId!: string;
}

const errors: Record<number, string> = {
  400: "Request failed validation or a domain rule",
  401: "Valid bearer token or credentials required",
  403: "Role does not permit this operation",
  404: "Resource was not found",
  409: "Conflict with existing state or a stale version",
  429: "Request limit exceeded",
  500: "Internal server error",
  503: "Database unavailable",
};

export const ApiErrors = (...statuses: number[]) =>
  applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({ status, description: errors[status], type: ErrorBody }),
    ),
  );

@Injectable()
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  constructor(private readonly settings: Settings) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { actor?: { id?: string } }>();
    const response = http.getResponse<Response>();
    const requestId = String(
      response.getHeader("X-Request-Id") ?? randomUUID(),
    );
    const statusCode = error instanceof HttpException ? error.getStatus() : 500;
    const code = HttpStatus[statusCode] ?? "INTERNAL_SERVER_ERROR";
    const payload =
      error instanceof HttpException ? error.getResponse() : undefined;
    const value =
      typeof payload === "object"
        ? (payload as { message?: string | string[] }).message
        : payload;
    const details =
      statusCode === 400 && Array.isArray(value) ? value : undefined;
    const message =
      statusCode >= 500
        ? (errors[statusCode] ?? errors[500])
        : details
          ? "Request failed validation"
          : typeof value === "string"
            ? value
            : (errors[statusCode] ?? "Request failed");
    if (statusCode >= 500 && this.settings.LOG_LEVEL !== "silent") {
      writeLog("error", {
        level: "error",
        event: "request.error",
        requestId,
        statusCode,
        method: request.method,
        route: request.route?.path ?? "unmatched",
        actorId: request.actor?.id,
        errorType:
          error instanceof Error ? error.constructor.name : "UnknownError",
      });
    }
    response.status(statusCode).json({
      statusCode,
      code,
      message,
      ...(details ? { details } : {}),
      requestId,
    });
  }
}

export function configureHttp(app: INestApplication, settings: Settings): void {
  app
    .getHttpAdapter()
    .getInstance()
    .set("trust proxy", settings.TRUST_PROXY_HOPS);
  app.setGlobalPrefix("api/v1");
  app.use(helmet());
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("Cache-Control", "no-store");
    if (settings.LOG_LEVEL === "info") {
      res.once("finish", () =>
        writeLog("info", {
          level: "info",
          event: "request.completed",
          requestId,
          method: req.method,
          route: req.route?.path ?? "unmatched",
          statusCode: res.statusCode,
          durationMs: Math.round((performance.now() - start) * 100) / 100,
          actorId: (req as Request & { actor?: { id?: string } }).actor?.id,
        }),
      );
    }
    next();
  });
  app.enableCors({
    origin: settings.CORS_ORIGINS,
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type"],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 600,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    }),
  );
  app.useGlobalFilters(new HttpErrorFilter(settings));
}
