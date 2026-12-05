import { MigrationInterface, QueryRunner } from "typeorm";

export class DataQuality1740000002000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE source
        ADD COLUMN source_type text NOT NULL DEFAULT 'OTHER'
          CHECK (source_type IN ('BOOK','ARTICLE','WEBSITE','ARCHIVE','REPORT','INTERVIEW','OTHER')),
        ADD COLUMN publisher text,
        ADD COLUMN language text,
        ADD COLUMN publication_date date,
        ADD COLUMN access_date date,
        ADD CONSTRAINT source_website_url_required
          CHECK (source_type <> 'WEBSITE' OR (url IS NOT NULL AND length(btrim(url)) > 0)),
        ADD CONSTRAINT source_access_date_order
          CHECK (publication_date IS NULL OR access_date IS NULL OR access_date >= publication_date);

      ALTER TABLE village
        ADD CONSTRAINT village_overview_source_required
          CHECK ((historical_overview IS NULL AND name_origin IS NULL) OR source_id IS NOT NULL) NOT VALID;

      ALTER TABLE village_name
        ADD CONSTRAINT village_historical_name_source_required
          CHECK (kind <> 'HISTORICAL' OR source_id IS NOT NULL) NOT VALID;

      ALTER TABLE knowledge_entry
        ADD CONSTRAINT knowledge_source_required
          CHECK (category NOT IN ('HISTORY','HERITAGE','LANDMARK') OR source_id IS NOT NULL) NOT VALID;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE knowledge_entry DROP CONSTRAINT knowledge_source_required;
      ALTER TABLE village_name DROP CONSTRAINT village_historical_name_source_required;
      ALTER TABLE village DROP CONSTRAINT village_overview_source_required;
      ALTER TABLE source
        DROP CONSTRAINT source_access_date_order,
        DROP CONSTRAINT source_website_url_required,
        DROP COLUMN access_date,
        DROP COLUMN publication_date,
        DROP COLUMN language,
        DROP COLUMN publisher,
        DROP COLUMN source_type;
    `);
  }
}
