import { ObjectLiteral, Repository } from "typeorm";

/** Creates a typed mock repository for isolated service tests. */
export function createMockRepository<T extends ObjectLiteral>(
  overrides: Partial<Record<keyof Repository<T>, unknown>> = {},
): jest.Mocked<Partial<Repository<T>>> {
  return {
    findAndCount: jest.fn(),
    findOneBy: jest.fn(),
    save: jest.fn(),
    create: jest.fn((input: Partial<T>) => input as T),
    merge: jest.fn(),
    existsBy: jest.fn(),
    ...overrides,
  } as jest.Mocked<Partial<Repository<T>>>;
}
