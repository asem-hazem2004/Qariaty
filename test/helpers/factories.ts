import { randomUUID } from "node:crypto";
import {
  Account,
  Category,
  KnowledgeEntry,
  Population,
  Role,
  Status,
  Village,
} from "../../src/database/models";

/** Creates an unsaved Village fixture with stable, unique test values. */
export function createVillage(overrides: Partial<Village> = {}): Village {
  const suffix = randomUUID().slice(0, 8);
  return Object.assign(new Village(), {
    id: randomUUID(),
    slug: `test-village-${suffix}`,
    nameAr: `قرية اختبار ${suffix}`,
    nameEn: `Test Village ${suffix}`,
    nameOrigin: null,
    governorate: "Test Governorate",
    municipality: null,
    locationDescription: null,
    historicalOverview: null,
    latitude: null,
    longitude: null,
    elevationM: null,
    landAreaKm2: null,
    sourceId: null,
    status: Status.PENDING,
    version: 1,
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

/** Creates an unsaved Account fixture. */
export function createUser(overrides: Partial<Account> = {}): Account {
  const suffix = randomUUID().slice(0, 8);
  return Object.assign(new Account(), {
    id: randomUUID(),
    email: `test-${suffix}@example.test`,
    passwordHash: "test-password-hash",
    role: Role.VIEWER,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

/** Creates an unsaved population record fixture. */
export function createPopulationRecord(
  input: { villageId: string; year?: number; count?: number },
  overrides: Partial<Population> = {},
): Population {
  return Object.assign(new Population(), {
    id: randomUUID(),
    villageId: input.villageId,
    sourceId: null,
    value: input.count ?? 1000,
    referenceYear: input.year ?? 1945,
    referenceDate: null,
    status: Status.PENDING,
    version: 1,
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

/** Creates an unsaved historical knowledge-entry fixture. */
export function createHistoricalRecord(
  villageId: string,
  overrides: Partial<KnowledgeEntry> = {},
): KnowledgeEntry {
  const suffix = randomUUID().slice(0, 8);
  return Object.assign(new KnowledgeEntry(), {
    id: randomUUID(),
    villageId,
    sourceId: null,
    category: Category.HISTORY,
    kind: "EVENT",
    title: `Historical event ${suffix}`,
    description: "Historical record fixture",
    eventDate: "1945-01-01",
    status: Status.PENDING,
    version: 1,
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}
