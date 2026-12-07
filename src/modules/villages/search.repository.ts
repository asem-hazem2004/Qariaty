import { Inject, Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { offset, Page, pageOf } from "../../common/http";
import { DATABASE } from "../../database/database";
import { VillageQuery, VillageSort, VillageView } from "./village.dto";

const orders: Record<VillageSort, string> = {
  slug: "slug ASC",
  name: 'lower(coalesce("nameEn", "nameAr")) ASC, id ASC',
  newest: '"createdAt" DESC, id DESC',
};

const projection = `
  v.id, v.slug, v.name_ar AS "nameAr", v.name_en AS "nameEn", v.governorate, v.municipality,
  v.name_origin AS "nameOrigin", v.location_description AS "locationDescription",
  v.historical_overview AS "historicalOverview", v.latitude, v.longitude,
  v.elevation_m AS "elevationM", v.land_area_km2 AS "landAreaKm2", v.source_id AS "sourceId",
  v.status, v.version, v.created_at AS "createdAt", v.updated_at AS "updatedAt", v.archived_at AS "archivedAt"
`;

@Injectable()
export class VillageSearchRepository {
  constructor(@Inject(DATABASE) private readonly db: DataSource) {}

  /** Builds a parameterized query with an allow-listed sort clause. */
  build(query: VillageQuery): { sql: string; values: (string | number)[] } {
    const values: (string | number)[] = [];
    const bind = (value: string | number) => "$" + values.push(value);
    const conditions = ["v.archived_at IS NULL"];
    let match = "";
    if (query.q) {
      const pattern = bind("%" + query.q.replace(/[\\%_]/g, "\\$&") + "%");
      match = `
        JOIN (
          SELECT id FROM village WHERE archived_at IS NULL AND
            (lower(name_ar) LIKE lower(${pattern}) OR lower(name_en) LIKE lower(${pattern}))
          UNION
          SELECT village_id FROM village_name WHERE archived_at IS NULL AND lower(name) LIKE lower(${pattern})
        ) matches ON matches.id = v.id
      `;
    }
    if (query.governorate)
      conditions.push(
        "lower(v.governorate) = lower(" + bind(query.governorate) + ")",
      );
    if (query.status) conditions.push("v.status = " + bind(query.status));
    const where = conditions.join(" AND ");
    const order = orders[query.sort];
    const limit = bind(query.limit);
    const skip = bind(offset(query));

    // Count and page share one database snapshot, including when OFFSET yields no rows.
    const sql = `
      WITH matched AS MATERIALIZED (
        SELECT ${projection} FROM village v ${match} WHERE ${where}
      ), paged AS (
        SELECT * FROM matched ORDER BY ${order} LIMIT ${limit} OFFSET ${skip}
      )
      SELECT paged.*, totals.total FROM (SELECT count(*)::integer AS total FROM matched) totals
      LEFT JOIN paged ON true ORDER BY ${order}
    `;
    return { sql, values };
  }

  /** Executes a search and returns a stable page with its total match count. */
  async list(query: VillageQuery): Promise<Page<VillageView>> {
    const { sql, values } = this.build(query);
    const rows: (VillageView & { total: number })[] = await this.db.query(
      sql,
      values,
    );
    const items = rows
      .filter((row) => row.id)
      .map(({ total: _total, ...village }) => {
        void _total;
        return village;
      });
    return pageOf(items, rows[0]?.total ?? 0, query);
  }
}
