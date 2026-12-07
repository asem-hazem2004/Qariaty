import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import { DataSource } from "typeorm";
import { Page, PageQuery, offset, pageOf } from "../../common/http";
import { SETTINGS, Settings } from "../../config/settings";
import { DATABASE } from "../../database/database";
import { ACCOUNT_MANAGEMENT_LOCK_ID } from "../../database/locks";
import { Account, AuditEvent, Role } from "../../database/models";
import {
  AccountView,
  CreateAccountDto,
  LoginDto,
  UpdateAccountDto,
} from "./auth.dto";
import { hashPassword, validatePassword } from "./credentials";

export function accountView(account: Account): AccountView {
  const { id, email, role, active, createdAt, updatedAt } = account;
  return { id, email, role, active, createdAt, updatedAt };
}

function accountAuditState(account: Account) {
  return { id: account.id, role: account.role, active: account.active };
}

@Injectable()
export class AuthService {
  private readonly dummyHash: Promise<string>;

  constructor(
    @Inject(DATABASE) private readonly db: DataSource,
    private readonly jwt: JwtService,
    @Inject(SETTINGS) private readonly settings: Settings,
  ) {
    this.dummyHash = bcrypt.hash(
      randomBytes(24).toString("hex"),
      settings.BCRYPT_ROUNDS,
    );
  }

  /** Verifies credentials and returns a signed bearer token. */
  async login(
    input: LoginDto,
  ): Promise<{ accessToken: string; tokenType: "Bearer"; expiresIn: number }> {
    validatePassword(input.password);
    const account = await this.db
      .getRepository(Account)
      .createQueryBuilder("account")
      .addSelect("account.passwordHash")
      .where("account.email = :email", { email: input.email })
      .getOne();
    const matched = await bcrypt.compare(
      input.password,
      account?.passwordHash ?? (await this.dummyHash),
    );
    if (!matched || !account?.active)
      throw new UnauthorizedException("Invalid credentials");
    return {
      accessToken: await this.jwt.signAsync({ sub: account.id }),
      tokenType: "Bearer",
      expiresIn: this.settings.JWT_TTL_SECONDS,
    };
  }

  /** Validates a bearer token and loads its active account. */
  async authenticate(token: string): Promise<AccountView> {
    let subject: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub?: unknown }>(token);
      if (
        typeof payload.sub !== "string" ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(payload.sub)
      )
        throw new Error();
      subject = payload.sub;
    } catch {
      throw new UnauthorizedException("Invalid or expired access token");
    }
    const account = await this.db
      .getRepository(Account)
      .findOneBy({ id: subject, active: true });
    if (!account) throw new UnauthorizedException("Account unavailable");
    return accountView(account);
  }

  /** Lists accounts for an administrator in deterministic email order. */
  async list(actorId: string, query: PageQuery): Promise<Page<AccountView>> {
    await this.requireAdministrator(actorId);
    const [accounts, total] = await this.db
      .getRepository(Account)
      .findAndCount({
        order: { email: "ASC" },
        skip: offset(query),
        take: query.limit,
      });
    return pageOf(accounts.map(accountView), total, query);
  }

  /** Creates an account and its audit event in one transaction. */
  async create(actorId: string, input: CreateAccountDto): Promise<AccountView> {
    const passwordHash = await hashPassword(
      input.password,
      this.settings.BCRYPT_ROUNDS,
    );
    try {
      const account = await this.db.transaction(async (manager) => {
        await manager.query("SELECT pg_advisory_xact_lock($1)", [
          ACCOUNT_MANAGEMENT_LOCK_ID,
        ]);
        const accounts = manager.getRepository(Account);
        const actor = await accounts.findOneBy({
          id: actorId,
          active: true,
          role: Role.ADMIN,
        });
        if (!actor)
          throw new ForbiddenException("Administrator account required");
        const created = await accounts.save(
          accounts.create({
            email: input.email,
            role: input.role,
            active: true,
            passwordHash,
          }),
        );
        await manager.getRepository(AuditEvent).insert({
          villageId: null,
          actorId,
          entityId: created.id,
          resource: "account",
          action: "CREATE",
          reason: "Account created by administrator",
          before: null,
          after: accountAuditState(created),
        });
        return created;
      });
      return accountView(account);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        throw new ConflictException("Account email already exists");
      }
      throw error;
    }
  }

  private async requireAdministrator(actorId: string): Promise<void> {
    const actor = await this.db.getRepository(Account).findOneBy({
      id: actorId,
      active: true,
      role: Role.ADMIN,
    });
    if (!actor) throw new ForbiddenException("Administrator account required");
  }

  /** Updates another account and records the change atomically. */
  async update(
    actorId: string,
    targetId: string,
    input: UpdateAccountDto,
  ): Promise<AccountView> {
    if (actorId === targetId)
      throw new ForbiddenException(
        "Administrators cannot change their own role or active state",
      );
    if (input.role === undefined && input.active === undefined)
      throw new BadRequestException("Provide a role or active state");
    return this.db.transaction(async (manager) => {
      // Serialize account management and recheck the actor so concurrent admins cannot lock each other out.
      await manager.query("SELECT pg_advisory_xact_lock($1)", [
        ACCOUNT_MANAGEMENT_LOCK_ID,
      ]);
      const accounts = manager.getRepository(Account);
      const actor = await accounts.findOneBy({
        id: actorId,
        active: true,
        role: Role.ADMIN,
      });
      if (!actor)
        throw new ForbiddenException("Administrator account required");
      const account = await accounts.findOneBy({ id: targetId });
      if (!account) throw new NotFoundException("Account not found");
      const before = accountAuditState(account);
      accounts.merge(account, {
        ...(input.role !== undefined && { role: input.role }),
        ...(input.active !== undefined && { active: input.active }),
      });
      const updated = await accounts.save(account);
      await manager.getRepository(AuditEvent).insert({
        villageId: null,
        actorId,
        entityId: updated.id,
        resource: "account",
        action: "UPDATE",
        reason: "Administrator changed account role or active state",
        before,
        after: accountAuditState(updated),
      });
      return accountView(updated);
    });
  }
}
