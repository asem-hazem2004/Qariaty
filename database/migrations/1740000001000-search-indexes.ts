import { MigrationInterface, QueryRunner } from "typeorm";

export class SearchIndexes1740000001000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      CREATE INDEX village_name_ar_trgm ON village USING gin (lower(name_ar) gin_trgm_ops) WHERE archived_at IS NULL;
      CREATE INDEX village_name_en_trgm ON village USING gin (lower(name_en) gin_trgm_ops) WHERE archived_at IS NULL;
      CREATE INDEX village_name_trgm ON village_name USING gin (lower(name) gin_trgm_ops) WHERE archived_at IS NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    // pg_trgm may also be in use by another application in this database.
    await runner.query(
      "DROP INDEX village_name_trgm, village_name_en_trgm, village_name_ar_trgm",
    );
  }
}
