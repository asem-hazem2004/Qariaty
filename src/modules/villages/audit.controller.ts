import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { ApiErrors, PageQuery } from "../../common/http";
import { ApiPage, Operation } from "../../common/openapi";
import { Role } from "../../database/models";
import { Roles } from "../auth/access";
import { AuditView } from "./village.dto";
import { TrackedStore } from "./tracked-store";

@ApiTags("Audit")
@ApiBearerAuth()
@ApiErrors(400, 401, 403, 429, 500)
@Roles(Role.ADMIN)
@Controller("audit")
export class AuditController {
  constructor(private readonly store: TrackedStore) {}

  @Get()
  @Operation("Read global account and citation audit history", "ADMIN")
  @ApiPage(AuditView)
  adminAudit(@Query() query: PageQuery) {
    return this.store.adminAudit(query);
  }
}
