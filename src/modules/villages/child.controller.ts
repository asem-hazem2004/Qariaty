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
  Type,
  ValidationPipe,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { DeepPartial } from "typeorm";
import { ApiErrors, PageQuery } from "../../common/http";
import { ApiPage, Operation } from "../../common/openapi";
import { Category, Role, Status, VillageChild } from "../../database/models";
import { Actor, reviewers, Roles, writers } from "../auth/access";
import { AccountView } from "../auth/auth.dto";
import {
  TrackedResource,
  TrackedStore,
  entries,
  names,
  nearby,
  populations,
} from "./tracked-store";
import { ArchiveQuery } from "./village.controller";
import {
  ChangeInput,
  EntryInput,
  EntryQuery,
  EntryUpdate,
  EntryView,
  NameInput,
  NameUpdate,
  NameView,
  NearbyInput,
  NearbyUpdate,
  NearbyView,
  PopulationInput,
  PopulationUpdate,
  PopulationView,
  ReviewInput,
} from "./village.dto";

// The child collections share the same lifecycle. Explicit pipe types preserve
// runtime validation and Swagger schemas when TypeScript erases generic types.
function childController<
  T extends VillageChild,
  Input extends DeepPartial<T> & { reason: string },
  Update extends ChangeInput,
>(
  resource: TrackedResource<T>,
  title: string,
  inputType: Type<Input>,
  updateType: Type<Update>,
  viewType: Type<unknown>,
  queryType: Type<PageQuery> = PageQuery,
) {
  const validateAs = (expectedType: Type<unknown>) =>
    new ValidationPipe({
      expectedType,
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      validationError: { target: false, value: false },
    });
  const listFilters: MethodDecorator =
    resource.name === "entries"
      ? (target, key, descriptor) => {
          ApiQuery({ name: "category", enum: Category, required: false })(
            target,
            key,
            descriptor,
          );
          ApiQuery({ name: "status", enum: Status, required: false })(
            target,
            key,
            descriptor,
          );
        }
      : () => undefined;

  @ApiTags(title)
  @ApiBearerAuth()
  @ApiErrors(400, 401, 404, 429, 500)
  @Controller("villages/:villageId/" + resource.name)
  class ChildController {
    constructor(private readonly store: TrackedStore) {}

    @Get()
    @Operation("List " + title.toLowerCase())
    @listFilters
    @ApiQuery({
      name: "page",
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 10000, default: 1 },
    })
    @ApiQuery({
      name: "limit",
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
    })
    @ApiPage(viewType)
    list(
      @Param("villageId", ParseUUIDPipe) villageId: string,
      @Query(validateAs(queryType)) query: Pick<PageQuery, "page" | "limit">,
    ) {
      return this.store.list(resource, villageId, query);
    }

    @Get(":id")
    @Operation("Retrieve a village record")
    @ApiOkResponse({ type: viewType })
    get(
      @Param("villageId", ParseUUIDPipe) villageId: string,
      @Param("id", ParseUUIDPipe) id: string,
    ) {
      return this.store.get(resource, villageId, id);
    }

    @Post()
    @Roles(...writers)
    @Operation("Create a pending village record", "ADMIN or EDITOR")
    @ApiBody({ type: inputType })
    @ApiCreatedResponse({ type: viewType })
    @ApiErrors(403, 409)
    create(
      @Actor() actor: AccountView,
      @Param("villageId", ParseUUIDPipe) villageId: string,
      @Body(validateAs(inputType)) input: Input,
    ) {
      const { reason, ...fields } = input;
      return this.store.create(
        resource,
        actor.id,
        fields as unknown as DeepPartial<T>,
        reason,
        villageId,
      );
    }

    @Patch(":id")
    @Roles(...writers)
    @Operation(
      "Edit a village record using its current version",
      "ADMIN or EDITOR",
    )
    @ApiBody({ type: updateType })
    @ApiOkResponse({ type: viewType })
    @ApiErrors(403, 409)
    update(
      @Actor() actor: AccountView,
      @Param("villageId", ParseUUIDPipe) villageId: string,
      @Param("id", ParseUUIDPipe) id: string,
      @Body(validateAs(updateType)) { version, reason, ...fields }: Update,
    ) {
      return this.store.update(
        resource,
        actor.id,
        villageId,
        version,
        fields as unknown as DeepPartial<T>,
        reason,
        id,
      );
    }

    @Post(":id/reviews")
    @Roles(...reviewers)
    @HttpCode(200)
    @Operation("Verify a sourced record or reject it", "ADMIN or VERIFIER")
    @ApiOkResponse({ type: viewType })
    @ApiErrors(403, 409)
    review(
      @Actor() actor: AccountView,
      @Param("villageId", ParseUUIDPipe) villageId: string,
      @Param("id", ParseUUIDPipe) id: string,
      @Body() input: ReviewInput,
    ) {
      return this.store.review(resource, actor.id, villageId, input, id);
    }

    @Delete(":id")
    @Roles(Role.ADMIN)
    @HttpCode(204)
    @Operation("Archive a village record", "ADMIN")
    @ApiNoContentResponse()
    @ApiErrors(403, 409)
    archive(
      @Actor() actor: AccountView,
      @Param("villageId", ParseUUIDPipe) villageId: string,
      @Param("id", ParseUUIDPipe) id: string,
      @Query() query: ArchiveQuery,
    ) {
      return this.store.archive(
        resource,
        actor.id,
        villageId,
        query.version,
        query.reason,
        id,
      );
    }
  }
  Object.defineProperty(ChildController, "name", {
    value: resource.model.name + "Controller",
  });
  return ChildController;
}

export const childControllers = [
  childController(names, "Village names", NameInput, NameUpdate, NameView),
  childController(
    populations,
    "Population history",
    PopulationInput,
    PopulationUpdate,
    PopulationView,
  ),
  childController(
    entries,
    "Knowledge entries",
    EntryInput,
    EntryUpdate,
    EntryView,
    EntryQuery,
  ),
  childController(
    nearby,
    "Nearby places",
    NearbyInput,
    NearbyUpdate,
    NearbyView,
  ),
];
