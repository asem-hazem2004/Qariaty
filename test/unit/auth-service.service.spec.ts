import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { randomUUID } from "node:crypto";
import { DataSource, EntityManager, Repository } from "typeorm";
import { PageQuery } from "../../src/common/http";
import { readSettings } from "../../src/config/settings";
import { Account, Role } from "../../src/database/models";
import { AuthService } from "../../src/modules/auth/auth.service";
import { createMockRepository } from "../helpers/mock-repository";

function account(overrides: Partial<Account> = {}): Account {
  return Object.assign(new Account(), {
    id: randomUUID(),
    email: "admin@example.test",
    passwordHash: "unused",
    role: Role.ADMIN,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

function service(
  accountRepository: jest.Mocked<Partial<Repository<Account>>>,
  manager?: EntityManager,
) {
  const settings = readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qaryati_test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters",
    BCRYPT_ROUNDS: "10",
  });
  const db = {
    getRepository: jest.fn().mockReturnValue(accountRepository),
    transaction: jest.fn(
      async (operation: (value: EntityManager) => Promise<unknown>) =>
        operation(
          manager ??
            ({
              getRepository: jest.fn().mockReturnValue(accountRepository),
              query: jest.fn(),
            } as unknown as EntityManager),
        ),
    ),
  } as unknown as DataSource;
  return new AuthService(
    db,
    new JwtService({ secret: settings.JWT_SECRET }),
    settings,
  );
}

describe("AuthService", () => {
  beforeEach(() => jest.clearAllMocks());

  describe("list", () => {
    it("should list accounts for an active administrator", async () => {
      const admin = account();
      const repository = createMockRepository<Account>({
        findOneBy: jest.fn().mockResolvedValue(admin),
        findAndCount: jest.fn().mockResolvedValue([[admin], 1]),
      });

      await expect(
        service(repository).list(admin.id, new PageQuery()),
      ).resolves.toMatchObject({
        items: [{ id: admin.id, role: Role.ADMIN }],
        total: 1,
      });
      expect(repository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 20,
        }),
      );
    });

    it("should reject non-administrators", async () => {
      const repository = createMockRepository<Account>({
        findOneBy: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service(repository).list(randomUUID(), new PageQuery()),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(repository.findAndCount).not.toHaveBeenCalled();
    });

    it("should propagate repository errors", async () => {
      const error = new Error("account query failed");
      const repository = createMockRepository<Account>({
        findOneBy: jest.fn().mockResolvedValue(account()),
        findAndCount: jest.fn().mockRejectedValue(error),
      });

      await expect(
        service(repository).list(randomUUID(), new PageQuery()),
      ).rejects.toBe(error);
    });
  });

  describe("update", () => {
    it("should reject updating the administrator's own role or active state", async () => {
      const id = randomUUID();
      await expect(
        service(createMockRepository<Account>()).update(id, id, {
          role: Role.VIEWER,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("should reject an empty update", async () => {
      await expect(
        service(createMockRepository<Account>()).update(
          randomUUID(),
          randomUUID(),
          {},
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("should update a target account and write an audit event", async () => {
      const target = account({
        role: Role.VIEWER,
        email: "target@example.test",
      });
      const repository = createMockRepository<Account>({
        findOneBy: jest
          .fn()
          .mockResolvedValueOnce(account())
          .mockResolvedValueOnce(target),
        merge: jest.fn((value: Account, fields: Partial<Account>) =>
          Object.assign(value, fields),
        ),
        save: jest.fn().mockImplementation(async (value: Account) => value),
      });
      const auditInsert = jest.fn().mockResolvedValue({});
      const manager = {
        query: jest.fn().mockResolvedValue([]),
        getRepository: jest.fn((model: unknown) =>
          model === Account ? repository : { insert: auditInsert },
        ),
      } as unknown as EntityManager;

      await expect(
        service(repository, manager).update(randomUUID(), target.id, {
          role: Role.EDITOR,
        }),
      ).resolves.toMatchObject({ id: target.id, role: Role.EDITOR });
      expect(repository.save).toHaveBeenCalledTimes(1);
      expect(auditInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          resource: "account",
          action: "UPDATE",
        }),
      );
    });

    it("should throw NotFoundException when target account is missing", async () => {
      const repository = createMockRepository<Account>({
        findOneBy: jest
          .fn()
          .mockResolvedValueOnce(account())
          .mockResolvedValueOnce(null),
      });
      const manager = {
        query: jest.fn().mockResolvedValue([]),
        getRepository: jest.fn().mockReturnValue(repository),
      } as unknown as EntityManager;

      await expect(
        service(repository, manager).update(randomUUID(), randomUUID(), {
          active: false,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("create", () => {
    it("should translate duplicate email database conflicts", async () => {
      const repository = createMockRepository<Account>();
      const dbError = Object.assign(new Error("duplicate"), { code: "23505" });
      const manager = {
        query: jest.fn(),
        getRepository: jest.fn().mockReturnValue({
          findOneBy: jest.fn().mockResolvedValue(account()),
          create: jest.fn(),
          save: jest.fn().mockRejectedValue(dbError),
        }),
      } as unknown as EntityManager;

      await expect(
        service(repository, manager).create(randomUUID(), {
          email: "duplicate@example.test",
          password: "Valid-test-password-42",
          role: Role.VIEWER,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
