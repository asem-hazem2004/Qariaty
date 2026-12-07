import "reflect-metadata";
import { writeLog } from "../../src/common/logging";
import { readSettings } from "../../src/config/settings";
import { createDatabase } from "../../src/database/database";
import { SYNTHETIC_SEED_LOCK_ID } from "../../src/database/locks";
import {
  Category,
  KnowledgeEntry,
  NameKind,
  NearbyPlace,
  PlaceKind,
  Population,
  Source,
  Village,
  VillageName,
} from "../../src/database/models";

async function main() {
  const settings = readSettings();
  if (settings.NODE_ENV === "production")
    throw new Error("Synthetic seed is restricted to development and test");
  const db = await createDatabase(settings).initialize();
  try {
    await db.transaction(async (manager) => {
      await manager.query("SELECT pg_advisory_xact_lock($1)", [
        SYNTHETIC_SEED_LOCK_ID,
      ]);
      if (await manager.existsBy(Village, { slug: "synthetic-demo" })) return;
      const source = await manager.save(Source, {
        title: "SYNTHETIC fixture metadata",
        citation:
          "Generated for development and testing. Claims and values do not describe a real village.",
      });
      const village = await manager.save(Village, {
        slug: "synthetic-demo",
        nameAr: "قرية اختبار اصطناعية",
        nameEn: "Synthetic Demo Village",
        governorate: "Synthetic Test District",
        locationDescription: "Generated fixture coordinates.",
        latitude: 31.9,
        longitude: 35.2,
        sourceId: source.id,
      });
      const link = { villageId: village.id, sourceId: source.id };
      await manager.insert(VillageName, {
        ...link,
        name: "Synthetic Demo Alias",
        kind: NameKind.ALTERNATIVE,
      });
      await manager.insert(
        Population,
        [1997, 2007, 2017].map((referenceYear, index) => ({
          ...link,
          referenceYear,
          value: 100 + index * 50,
        })),
      );
      await manager.insert(NearbyPlace, {
        ...link,
        kind: PlaceKind.CITY,
        name: "Synthetic Test City",
        relationship: "North",
      });
      await manager.insert(KnowledgeEntry, [
        {
          ...link,
          category: Category.HISTORY,
          kind: "EVENT",
          title: "Synthetic event",
          eventDate: "2007-01-01",
        },
        {
          ...link,
          category: Category.HERITAGE,
          kind: "CRAFT",
          title: "Synthetic craft",
        },
        {
          ...link,
          category: Category.LANDMARK,
          kind: "SPRING",
          title: "Synthetic spring",
        },
        {
          ...link,
          category: Category.ECONOMY,
          kind: "CROP",
          title: "Synthetic crop",
        },
        {
          ...link,
          category: Category.FACILITY,
          kind: "SCHOOL",
          title: "Synthetic school",
        },
      ]);
    });
    writeLog("info", { event: "database.synthetic_seed.completed" });
  } finally {
    await db.destroy();
  }
}
main().catch(() => {
  writeLog("error", {
    event: "database.synthetic_seed.failed",
    reason:
      "Seed failed; check that migrations ran and configuration is development or test",
  });
  process.exitCode = 1;
});
