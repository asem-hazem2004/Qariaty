import { DataSource } from "typeorm";
import { Initial1740000000000 } from "../../database/migrations/1740000000000-initial";
import { SearchIndexes1740000001000 } from "../../database/migrations/1740000001000-search-indexes";
import { DataQuality1740000002000 } from "../../database/migrations/1740000002000-data-quality";
import { ReviewAudit1740000003000 } from "../../database/migrations/1740000003000-review-audit";
import { GlobalAudit1740000004000 } from "../../database/migrations/1740000004000-global-audit";
import { Settings } from "../config/settings";
import { entities } from "./models";

export const DATABASE = Symbol("DATABASE");

export function createDatabase(
  settings: Settings,
  baseline = false,
): DataSource {
  return new DataSource({
    type: "postgres",
    url: settings.DATABASE_URL,
    poolSize: settings.DB_POOL_SIZE,
    connectTimeoutMS: 5000,
    installExtensions: false,
    synchronize: false,
    entities,
    migrations: baseline
      ? [Initial1740000000000]
      : [
          Initial1740000000000,
          SearchIndexes1740000001000,
          DataQuality1740000002000,
          ReviewAudit1740000003000,
          GlobalAudit1740000004000,
        ],
    migrationsTableName: "schema_migration",
    extra: { application_name: "qaryati" },
    migrationsTransactionMode: "each",
  });
}
