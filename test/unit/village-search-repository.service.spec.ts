import { DataSource } from "typeorm";
import { VillageQuery } from "../../src/modules/villages/village.dto";
import { VillageSearchRepository } from "../../src/modules/villages/search.repository";

describe("VillageSearchRepository", () => {
  beforeEach(() => jest.clearAllMocks());

  describe("build", () => {
    it("should build pagination SQL and bind values", () => {
      const db = {} as DataSource;
      const repository = new VillageSearchRepository(db);
      const query = new VillageQuery();
      Object.assign(query, {
        q: "Ram_lla",
        governorate: "Ramallah",
        limit: 10,
        page: 2,
      });

      const result = repository.build(query);

      expect(result.sql).toContain("LIKE lower($1)");
      expect(result.values).toEqual(["%Ram\\_lla%", "Ramallah", 10, 10]);
    });

    it("should omit search conditions for empty optional filters", () => {
      const repository = new VillageSearchRepository({} as DataSource);
      const query = new VillageQuery();
      const result = repository.build(query);

      expect(result.sql).not.toContain("JOIN (");
      expect(result.values).toEqual([20, 0]);
    });
  });

  describe("list", () => {
    it("should return a page and remove the internal total field", async () => {
      const db = {
        query: jest
          .fn()
          .mockResolvedValue([{ id: "one", nameAr: "قرية", total: 1 }]),
      } as unknown as DataSource;
      const repository = new VillageSearchRepository(db);
      const query = new VillageQuery();

      await expect(repository.list(query)).resolves.toMatchObject({
        items: [{ id: "one", nameAr: "قرية" }],
        total: 1,
      });
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    it("should propagate repository/database errors", async () => {
      const error = new Error("database unavailable");
      const db = {
        query: jest.fn().mockRejectedValue(error),
      } as unknown as DataSource;
      const repository = new VillageSearchRepository(db);

      await expect(repository.list(new VillageQuery())).rejects.toBe(error);
    });

    it("should return an empty page when no rows are returned", async () => {
      const db = {
        query: jest.fn().mockResolvedValue([]),
      } as unknown as DataSource;
      const repository = new VillageSearchRepository(db);

      await expect(repository.list(new VillageQuery())).resolves.toMatchObject({
        items: [],
        total: 0,
      });
    });
  });
});
