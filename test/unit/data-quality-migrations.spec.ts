import { QueryRunner } from "typeorm";
import { DataQuality1740000002000 } from "../../database/migrations/1740000002000-data-quality";
import { GlobalAudit1740000004000 } from "../../database/migrations/1740000004000-global-audit";
import { ReviewAudit1740000003000 } from "../../database/migrations/1740000003000-review-audit";

describe("data quality migrations", () => {
  it("adds source constraints, review provenance and append-only audit controls reversibly", async () => {
    const runner = { query: jest.fn().mockResolvedValue(undefined) };

    await new DataQuality1740000002000().up(runner as unknown as QueryRunner);
    const sourceSql = runner.query.mock.calls[0][0] as string;
    expect(sourceSql).toContain("source_website_url_required");
    expect(sourceSql).toContain("source_access_date_order");
    expect(sourceSql).toContain("knowledge_source_required");

    await new ReviewAudit1740000003000().up(runner as unknown as QueryRunner);
    const reviewSql = runner.query.mock.calls[1][0] as string;
    expect(reviewSql).toContain("reviewed_by uuid REFERENCES account(id)");
    expect(reviewSql).toContain("rejection_reason text");
    expect(reviewSql).toContain("audit_event_reason_required");
    expect(reviewSql).toContain("source_url_not_placeholder");
    expect(reviewSql).toContain("population_review_metadata_consistent");
    expect(reviewSql).toContain("CREATE TRIGGER audit_event_append_only");
    expect(reviewSql).toContain("CREATE TRIGGER audit_event_no_truncate");

    await new ReviewAudit1740000003000().down(runner as unknown as QueryRunner);
    const downSql = runner.query.mock.calls[2][0] as string;
    expect(downSql).toContain("DROP TRIGGER audit_event_append_only");
    expect(downSql).toContain("DROP TRIGGER audit_event_no_truncate");
    expect(downSql).toContain("DROP COLUMN reviewed_by");

    await new DataQuality1740000002000().down(runner as unknown as QueryRunner);
    const sourceDownSql = runner.query.mock.calls[3][0] as string;
    expect(sourceDownSql).toContain("DROP COLUMN source_type");
    expect(sourceDownSql).toContain(
      "DROP CONSTRAINT knowledge_source_required",
    );
  });

  it("allows global audit events without weakening append-only storage", async () => {
    const runner = { query: jest.fn().mockResolvedValue(undefined) };

    await new GlobalAudit1740000004000().up(runner as unknown as QueryRunner);
    const upSql = runner.query.mock.calls[0][0] as string;
    expect(upSql).toContain("ALTER COLUMN village_id DROP NOT NULL");
    expect(upSql).toContain("CREATE INDEX audit_event_global");
    expect(upSql).toContain("WHERE village_id IS NULL");

    await new GlobalAudit1740000004000().down(runner as unknown as QueryRunner);
    const downSql = runner.query.mock.calls[1][0] as string;
    expect(downSql).toContain("Cannot revert global audit");
    expect(downSql).toContain("ALTER COLUMN village_id SET NOT NULL");
  });
});
