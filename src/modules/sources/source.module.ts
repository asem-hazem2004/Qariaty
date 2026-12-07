import {
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from "@nestjs/swagger";
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Validate,
  ValidateIf,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";
import { DataSource, EntityManager } from "typeorm";
import {
  ApiErrors,
  offset,
  Page,
  PageQuery,
  pageOf,
  Trim,
} from "../../common/http";
import { ApiPage, Operation } from "../../common/openapi";
import { DATABASE } from "../../database/database";
import { AuditEvent, Source, SourceType } from "../../database/models";
import { Actor, Roles, writers } from "../auth/access";
import { AccountView } from "../auth/auth.dto";

const placeholderSourceText = new Set([
  "test",
  "testing",
  "example",
  "sample",
  "placeholder",
  "todo",
  "tbd",
  "n/a",
  "na",
  "none",
  "unknown",
  "source",
  "citation",
  "title here",
  "citation here",
  "lorem ipsum",
]);

@ValidatorConstraint({ name: "sourceDateOrder", async: false })
class SourceDateOrder implements ValidatorConstraintInterface {
  validate(accessDate: string | null | undefined, args: ValidationArguments) {
    const publicationDate = (args.object as SourceInput).publicationDate;
    return !accessDate || !publicationDate || accessDate >= publicationDate;
  }

  defaultMessage() {
    return "accessDate must not be earlier than publicationDate";
  }
}

@ValidatorConstraint({ name: "nonPlaceholderSourceText", async: false })
class NonPlaceholderSourceText implements ValidatorConstraintInterface {
  validate(value: unknown) {
    if (typeof value !== "string") return false;
    const normalized = value.trim().toLowerCase().replace(/\s+/g, " ");
    return (
      !placeholderSourceText.has(normalized) &&
      !/^(?:test|example|sample|placeholder)\s+(?:source|citation|title|reference)$/.test(
        normalized,
      )
    );
  }

  defaultMessage() {
    return "must contain source details, not placeholder text";
  }
}

@ValidatorConstraint({ name: "nonPlaceholderSourceUrl", async: false })
class NonPlaceholderSourceUrl implements ValidatorConstraintInterface {
  validate(value: unknown) {
    if (value === undefined || value === null) return true;
    if (typeof value !== "string") return false;
    try {
      const hostname = new URL(value).hostname.toLowerCase();
      return (
        ![
          "example.com",
          "example.net",
          "example.org",
          "test.com",
          "localhost",
          "invalid",
        ].some(
          (reserved) =>
            hostname === reserved || hostname.endsWith(`.${reserved}`),
        ) &&
        ![".example", ".test", ".invalid", ".localhost"].some((suffix) =>
          hostname.endsWith(suffix),
        )
      );
    } catch {
      return false;
    }
  }

  defaultMessage() {
    return "must not use a reserved placeholder domain";
  }
}

export class SourceInput {
  @ApiProperty({ example: "Archive catalogue", maxLength: 200 })
  @Trim()
  @IsString()
  @Length(1, 200)
  @Validate(NonPlaceholderSourceText)
  title!: string;

  @ApiProperty({
    example: "Archive collection 2, record 42, page 3",
    maxLength: 2000,
  })
  @Trim()
  @IsString()
  @Length(1, 2000)
  @Validate(NonPlaceholderSourceText)
  citation!: string;

  @ApiPropertyOptional({ enum: SourceType, default: SourceType.OTHER })
  @IsOptional()
  @IsEnum(SourceType)
  sourceType: SourceType = SourceType.OTHER;

  @ApiPropertyOptional({ type: String, maxLength: 300, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 300)
  publisher?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: "uri",
    nullable: true,
    maxLength: 2000,
  })
  @Trim()
  @ValidateIf(
    (source: SourceInput, value: string | null | undefined) =>
      source.sourceType === SourceType.WEBSITE ||
      (value !== undefined && value !== null),
  )
  @IsString()
  @Length(1, 2000)
  @IsUrl({
    protocols: ["https", "http"],
    require_protocol: true,
    disallow_auth: true,
  })
  @Validate(NonPlaceholderSourceUrl)
  url?: string | null;

  @ApiPropertyOptional({ type: String, maxLength: 35, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 35)
  language?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: "date",
    nullable: true,
    example: "1997-01-01",
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  publicationDate?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: "date",
    nullable: true,
    example: "2025-01-01",
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  @Validate(SourceDateOrder)
  accessDate?: string | null;
}

export class SourceView extends SourceInput {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() createdAt!: Date;
}

@Injectable()
export class SourceService {
  constructor(@Inject(DATABASE) private readonly db: DataSource) {}

  /** Lists sources with deterministic newest-first pagination. */
  async list(query: PageQuery): Promise<Page<Source>> {
    const [items, total] = await this.db.getRepository(Source).findAndCount({
      order: { createdAt: "DESC", id: "DESC" },
      skip: offset(query),
      take: query.limit,
    });
    return pageOf(items, total, query);
  }

  /** Retrieves a source by its identifier. */
  async get(id: string): Promise<Source> {
    const source = await this.db.getRepository(Source).findOneBy({ id });
    if (!source) throw new NotFoundException("Source not found");
    return source;
  }

  /** Creates a source and its audit record in one transaction. */
  create(actorId: string, input: SourceInput): Promise<Source> {
    return this.db.transaction(async (manager: EntityManager) => {
      const repository = manager.getRepository(Source);
      const source = await repository.save(repository.create(input));
      await manager.getRepository(AuditEvent).insert({
        villageId: null,
        actorId,
        entityId: source.id,
        resource: "source",
        action: "CREATE",
        reason: "Citation source created",
        before: null,
        after: { id: source.id, sourceType: source.sourceType },
      });
      return source;
    });
  }
}

@ApiTags("Sources")
@ApiBearerAuth()
@ApiErrors(400, 401, 429, 500)
@Controller("sources")
class SourceController {
  constructor(private readonly sources: SourceService) {}

  @Get()
  @Operation("List citations")
  @ApiPage(SourceView)
  list(@Query() query: PageQuery) {
    return this.sources.list(query);
  }

  @Get(":id")
  @Operation("Retrieve a citation")
  @ApiOkResponse({ type: SourceView })
  @ApiErrors(404)
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.sources.get(id);
  }

  @Post()
  @Roles(...writers)
  @Operation("Record a reusable immutable citation", "ADMIN or EDITOR")
  @ApiCreatedResponse({ type: SourceView })
  @ApiErrors(403)
  create(@Actor() actor: AccountView, @Body() input: SourceInput) {
    return this.sources.create(actor.id, input);
  }
}

@Module({ controllers: [SourceController], providers: [SourceService] })
export class SourceModule {}
