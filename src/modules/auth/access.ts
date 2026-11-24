import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Request } from "express";
import { Role } from "../../database/models";
import { AccountView } from "./auth.dto";
import { AuthService } from "./auth.service";

const PUBLIC = Symbol("PUBLIC");
const ROLES = Symbol("ROLES");
export const Public = () => SetMetadata(PUBLIC, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
export const writers = [Role.ADMIN, Role.EDITOR] as const;
export const reviewers = [Role.ADMIN, Role.VERIFIER] as const;

interface AuthenticatedRequest extends Request {
  actor?: AccountView;
}

export const Actor = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().actor,
);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.get("authorization")?.match(/^Bearer ([^\s,]+)$/i);
    if (!header)
      throw new UnauthorizedException("Bearer access token required");
    const actor = await this.auth.authenticate(header[1]);
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    if (roles && !roles.includes(actor.role))
      throw new ForbiddenException("Role does not permit this operation");
    request.actor = actor;
    return true;
  }
}
