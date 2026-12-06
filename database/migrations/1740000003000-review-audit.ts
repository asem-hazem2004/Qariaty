import { MigrationInterface, QueryRunner } from "typeorm";

export class ReviewAudit1740000003000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE village
        ADD COLUMN reviewed_by uuid REFERENCES account(id) ON DELETE RESTRICT,
        ADD COLUMN reviewed_at timestamptz,
        ADD COLUMN rejection_reason text;
      ALTER TABLE village_name
        ADD COLUMN reviewed_by uuid REFERENCES account(id) ON DELETE RESTRICT,
        ADD COLUMN reviewed_at timestamptz,
        ADD COLUMN rejection_reason text;
      ALTER TABLE population
        ADD COLUMN reviewed_by uuid REFERENCES account(id) ON DELETE RESTRICT,
        ADD COLUMN reviewed_at timestamptz,
        ADD COLUMN rejection_reason text;
      ALTER TABLE knowledge_entry
        ADD COLUMN reviewed_by uuid REFERENCES account(id) ON DELETE RESTRICT,
        ADD COLUMN reviewed_at timestamptz,
        ADD COLUMN rejection_reason text;
      ALTER TABLE nearby_place
        ADD COLUMN reviewed_by uuid REFERENCES account(id) ON DELETE RESTRICT,
        ADD COLUMN reviewed_at timestamptz,
        ADD COLUMN rejection_reason text;

      ALTER TABLE village
        ADD CONSTRAINT village_review_metadata_consistent CHECK (
          archived_at IS NOT NULL OR status = 'PENDING' OR
          (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND
            ((status = 'VERIFIED' AND rejection_reason IS NULL) OR
             (status = 'REJECTED' AND rejection_reason IS NOT NULL AND
              length(btrim(rejection_reason)) > 0))
        )) NOT VALID;
      ALTER TABLE village_name
        ADD CONSTRAINT village_name_review_metadata_consistent CHECK (
          archived_at IS NOT NULL OR status = 'PENDING' OR
          (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND
            ((status = 'VERIFIED' AND rejection_reason IS NULL) OR
             (status = 'REJECTED' AND rejection_reason IS NOT NULL AND
              length(btrim(rejection_reason)) > 0))
        )) NOT VALID;
      ALTER TABLE population
        ADD CONSTRAINT population_review_metadata_consistent CHECK (
          archived_at IS NOT NULL OR status = 'PENDING' OR
          (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND
            ((status = 'VERIFIED' AND rejection_reason IS NULL) OR
             (status = 'REJECTED' AND rejection_reason IS NOT NULL AND
              length(btrim(rejection_reason)) > 0))
        )) NOT VALID;
      ALTER TABLE knowledge_entry
        ADD CONSTRAINT knowledge_review_metadata_consistent CHECK (
          archived_at IS NOT NULL OR status = 'PENDING' OR
          (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND
            ((status = 'VERIFIED' AND rejection_reason IS NULL) OR
             (status = 'REJECTED' AND rejection_reason IS NOT NULL AND
              length(btrim(rejection_reason)) > 0))
        )) NOT VALID;
      ALTER TABLE nearby_place
        ADD CONSTRAINT nearby_review_metadata_consistent CHECK (
          archived_at IS NOT NULL OR status = 'PENDING' OR
          (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND
            ((status = 'VERIFIED' AND rejection_reason IS NULL) OR
             (status = 'REJECTED' AND rejection_reason IS NOT NULL AND
              length(btrim(rejection_reason)) > 0))
        )) NOT VALID;

      ALTER TABLE source
        ADD CONSTRAINT source_title_not_placeholder CHECK (
          length(btrim(title)) > 0 AND
          lower(btrim(title)) NOT IN ('test','testing','example','sample','placeholder','todo','tbd','n/a','na','none','unknown','source','citation','title here','citation here','lorem ipsum') AND
          lower(btrim(title)) !~ '^(test|example|sample|placeholder) (source|citation|title|reference)$'
        ) NOT VALID,
        ADD CONSTRAINT source_citation_not_placeholder CHECK (
          length(btrim(citation)) > 0 AND
          lower(btrim(citation)) NOT IN ('test','testing','example','sample','placeholder','todo','tbd','n/a','na','none','unknown','source','citation','title here','citation here','lorem ipsum') AND
          lower(btrim(citation)) !~ '^(test|example|sample|placeholder) (source|citation|title|reference)$'
        ) NOT VALID,
        ADD CONSTRAINT source_url_not_placeholder CHECK (
          url IS NULL OR (
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT IN ('example.com','example.net','example.org','test.com','localhost','example','test','invalid') AND
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT LIKE '%.example.com' AND
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT LIKE '%.example.net' AND
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT LIKE '%.example.org' AND
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT LIKE '%.example' AND
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT LIKE '%.test' AND
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT LIKE '%.invalid' AND
            lower(split_part(split_part(url, '/', 3), ':', 1)) NOT LIKE '%.localhost'
          )
        ) NOT VALID;

      ALTER TABLE audit_event
        ADD COLUMN reason text,
        ADD CONSTRAINT audit_event_reason_required
          CHECK (reason IS NOT NULL AND length(btrim(reason)) > 0) NOT VALID;

      CREATE FUNCTION prevent_audit_event_mutation() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'Audit events are append-only';
        END;
      $$;
      CREATE TRIGGER audit_event_append_only
        BEFORE UPDATE OR DELETE ON audit_event
        FOR EACH ROW EXECUTE FUNCTION prevent_audit_event_mutation();
      CREATE TRIGGER audit_event_no_truncate
        BEFORE TRUNCATE ON audit_event
        FOR EACH STATEMENT EXECUTE FUNCTION prevent_audit_event_mutation();
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP TRIGGER audit_event_append_only ON audit_event;
      DROP TRIGGER audit_event_no_truncate ON audit_event;
      DROP FUNCTION prevent_audit_event_mutation();
      ALTER TABLE audit_event
        DROP CONSTRAINT audit_event_reason_required,
        DROP COLUMN reason;
      ALTER TABLE source
        DROP CONSTRAINT source_url_not_placeholder,
        DROP CONSTRAINT source_citation_not_placeholder,
        DROP CONSTRAINT source_title_not_placeholder;
      ALTER TABLE nearby_place
        DROP CONSTRAINT nearby_review_metadata_consistent,
        DROP COLUMN rejection_reason,
        DROP COLUMN reviewed_at,
        DROP COLUMN reviewed_by;
      ALTER TABLE knowledge_entry
        DROP CONSTRAINT knowledge_review_metadata_consistent,
        DROP COLUMN rejection_reason,
        DROP COLUMN reviewed_at,
        DROP COLUMN reviewed_by;
      ALTER TABLE population
        DROP CONSTRAINT population_review_metadata_consistent,
        DROP COLUMN rejection_reason,
        DROP COLUMN reviewed_at,
        DROP COLUMN reviewed_by;
      ALTER TABLE village_name
        DROP CONSTRAINT village_name_review_metadata_consistent,
        DROP COLUMN rejection_reason,
        DROP COLUMN reviewed_at,
        DROP COLUMN reviewed_by;
      ALTER TABLE village
        DROP CONSTRAINT village_review_metadata_consistent,
        DROP COLUMN rejection_reason,
        DROP COLUMN reviewed_at,
        DROP COLUMN reviewed_by;
    `);
  }
}
