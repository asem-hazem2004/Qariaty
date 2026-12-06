import {
  Body,
  Controller,
  Get,
  Header,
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
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { ApiErrors, PageQuery } from "../../common/http";
import { ApiPage, Operation } from "../../common/openapi";
import { Role } from "../../database/models";
import { Actor, Public, Roles } from "./access";
import {
  AccountView,
  CreateAccountDto,
  LoginDto,
  TokenView,
  UpdateAccountDto,
} from "./auth.dto";
import { AuthService } from "./auth.service";

@ApiTags("Authentication")
@Controller("auth")
export class LoginController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  @Throttle({
    default: {
      limit: (context) => context.switchToHttp().getRequest().loginRateLimit,
    },
  })
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @Operation("Authenticate and issue a short-lived bearer token", "Public")
  @ApiOkResponse({ type: TokenView })
  @ApiErrors(400, 401, 429, 500)
  login(@Body() input: LoginDto) {
    return this.auth.login(input);
  }

  @Get("me")
  @ApiBearerAuth()
  @Operation("Get the authenticated account")
  @ApiOkResponse({ type: AccountView })
  @ApiErrors(401, 429, 500)
  me(@Actor() account: AccountView) {
    return account;
  }
}

@ApiTags("Accounts")
@ApiBearerAuth()
@ApiErrors(400, 401, 403, 429, 500)
@Roles(Role.ADMIN)
@Controller("accounts")
export class AccountController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @Operation("List accounts by email", "ADMIN")
  @ApiPage(AccountView)
  list(@Actor() actor: AccountView, @Query() query: PageQuery) {
    return this.auth.list(actor.id, query);
  }

  @Post()
  @Operation("Create an account", "ADMIN")
  @ApiCreatedResponse({ type: AccountView })
  @ApiErrors(409)
  create(@Actor() actor: AccountView, @Body() input: CreateAccountDto) {
    return this.auth.create(actor.id, input);
  }

  @Patch(":id")
  @Operation("Change another account’s role or active state", "ADMIN")
  @ApiOkResponse({ type: AccountView })
  @ApiErrors(404)
  update(
    @Actor() actor: AccountView,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: UpdateAccountDto,
  ) {
    return this.auth.update(actor.id, id, input);
  }
}
