import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { ApiErrors, PageQuery } from "../../common/http";
import { ApiPage, Operation } from "../../common/openapi";
import { Role } from "../../database/models";
import { Actor, reviewers, Roles, writers } from "../auth/access";
import { AccountView } from "../auth/auth.dto";
import { VillageSearchRepository } from "./search.repository";
import { TrackedStore, villages } from "./tracked-store";
import {
  AuditView,
  ChangeInput,
  ReviewInput,
  VillageInput,
  VillageQuery,
  VillageUpdate,
  VillageView,
} from "./village.dto";

export class ArchiveQuery extends ChangeInput {
  @Transform(({ value }) =>
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
  )
  declare version: number;
}

@ApiTags("Villages")
@ApiBearerAuth()
@ApiErrors(400, 401, 429, 500)
@Controller("villages")
export class VillageController {
  constructor(
    private readonly store: TrackedStore,
    private readonly search: VillageSearchRepository,
  ) {}

  @Get()
  @Operation("List, filter, search and sort active villages")
  @ApiPage(VillageView)
  list(@Query() query: VillageQuery) {
    return this.search.list(query);
  }

  @Get(":villageId")
  @Operation("Retrieve a village’s identity, geography and overview")
  @ApiOkResponse({ type: VillageView })
  @ApiErrors(404)
  get(@Param("villageId", ParseUUIDPipe) id: string) {
    return this.store.get(villages, id);
  }

  @Post()
  @Roles(...writers)
  @Operation("Create a pending village", "ADMIN or EDITOR")
  @ApiCreatedResponse({ type: VillageView })
  @ApiErrors(403, 409)
  create(
    @Actor() actor: AccountView,
    @Body() { reason, ...fields }: VillageInput,
  ) {
    return this.store.create(villages, actor.id, fields, reason);
  }

  @Patch(":villageId")
  @Roles(...writers)
  @Operation("Edit a village using its current version", "ADMIN or EDITOR")
  @ApiOkResponse({ type: VillageView })
  @ApiErrors(403, 404, 409)
  update(
    @Actor() actor: AccountView,
    @Param("villageId", ParseUUIDPipe) id: string,
    @Body() { version, reason, ...fields }: VillageUpdate,
  ) {
    return this.store.update(villages, actor.id, id, version, fields, reason);
  }

  @Post(":villageId/reviews")
  @Roles(...reviewers)
  @HttpCode(200)
  @Operation("Verify a sourced village or reject it", "ADMIN or VERIFIER")
  @ApiOkResponse({ type: VillageView })
  @ApiErrors(403, 404, 409)
  review(
    @Actor() actor: AccountView,
    @Param("villageId", ParseUUIDPipe) id: string,
    @Body() input: ReviewInput,
  ) {
    return this.store.review(villages, actor.id, id, input);
  }

  @Delete(":villageId")
  @Roles(Role.ADMIN)
  @HttpCode(204)
  @Operation("Archive a village and hide its child resources", "ADMIN")
  @ApiNoContentResponse()
  @ApiErrors(403, 404, 409)
  archive(
    @Actor() actor: AccountView,
    @Param("villageId", ParseUUIDPipe) id: string,
    @Query() query: ArchiveQuery,
  ) {
    return this.store.archive(
      villages,
      actor.id,
      id,
      query.version,
      query.reason,
    );
  }

  @Get(":villageId/audit")
  @Roles(...reviewers)
  @Operation(
    "Read village audit history, including archived resources",
    "ADMIN or VERIFIER",
  )
  @ApiPage(AuditView)
  @ApiErrors(403, 404)
  audit(
    @Param("villageId", ParseUUIDPipe) id: string,
    @Query() query: PageQuery,
  ) {
    return this.store.audit(id, query);
  }
}
