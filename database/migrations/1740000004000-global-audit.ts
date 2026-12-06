import { MigrationInterface, QueryRunner } from "typeorm";

export class GlobalAudit1740000004000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE audit_event
        ALTER COLUMN village_id DROP NOT NULL;
      CREATE INDEX audit_event_global
        ON audit_event (created_at DESC, id DESC)
        WHERE village_id IS NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM audit_event WHERE village_id IS NULL) THEN
          RAISE EXCEPTION 'Cannot revert global audit while global audit events exist';
        END IF;
      END;
      $$;
      DROP INDEX audit_event_global;
      ALTER TABLE audit_event
        ALTER COLUMN village_id SET NOT NULL;
    `);
  }
}
