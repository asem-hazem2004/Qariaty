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
import { IsOptional, IsString, IsUrl, Length } from "class-validator";
import { DataSource } from "typeorm";
import { ApiErrors, offset, PageQuery, pageOf, Trim } from "../../common/http";
import { ApiPage, Operation } from "../../common/openapi";
import { DATABASE } from "../../database/database";
import { Source } from "../../database/models";
import { Roles, writers } from "../auth/access";

export class SourceInput {
  @ApiProperty({ example: "Archive catalogue", maxLength: 200 })
  @Trim()
  @IsString()
  @Length(1, 200)
  title!: string;

  @ApiProperty({
    example: "Archive collection 2, record 42, page 3",
    maxLength: 2000,
  })
  @Trim()
  @IsString()
  @Length(1, 2000)
  citation!: string;

  @ApiPropertyOptional({
    type: String,
    format: "uri",
    nullable: true,
    maxLength: 2000,
  })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @IsUrl({
    protocols: ["https", "http"],
    require_protocol: true,
    disallow_auth: true,
  })
  url?: string | null;
}

export class SourceView extends SourceInput {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() createdAt!: Date;
}

@Injectable()
class SourceService {
  constructor(@Inject(DATABASE) private readonly db: DataSource) {}

  async list(query: PageQuery) {
    const [items, total] = await this.db.getRepository(Source).findAndCount({
      order: { createdAt: "DESC", id: "DESC" },
      skip: offset(query),
      take: query.limit,
    });
    return pageOf(items, total, query);
  }

  async get(id: string) {
    const source = await this.db.getRepository(Source).findOneBy({ id });
    if (!source) throw new NotFoundException("Source not found");
    return source;
  }

  create(input: SourceInput) {
    const repository = this.db.getRepository(Source);
    return repository.save(repository.create(input));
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
  create(@Body() input: SourceInput) {
    return this.sources.create(input);
  }
}

@Module({ controllers: [SourceController], providers: [SourceService] })
export class SourceModule {}
