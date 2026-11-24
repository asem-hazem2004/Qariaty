import { MigrationInterface, QueryRunner } from "typeorm";

export class Initial1740000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE account (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL UNIQUE CHECK (email = lower(email)),
        password_hash text NOT NULL,
        role text NOT NULL CHECK (role IN ('ADMIN','EDITOR','VERIFIER','VIEWER')),
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE source (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        title text NOT NULL,
        citation text NOT NULL,
        url text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE village (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        name_ar text NOT NULL,
        name_en text,
        governorate text NOT NULL,
        municipality text,
        name_origin text,
        location_description text,
        historical_overview text,
        latitude double precision CHECK (latitude BETWEEN -90 AND 90),
        longitude double precision CHECK (longitude BETWEEN -180 AND 180),
        elevation_m double precision,
        land_area_km2 double precision CHECK (land_area_km2 > 0 AND land_area_km2 < 'Infinity'),
        source_id uuid REFERENCES source(id),
        status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
        version integer NOT NULL DEFAULT 1 CHECK (version > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        archived_at timestamptz,
        CHECK ((latitude IS NULL) = (longitude IS NULL))
      );
      CREATE INDEX village_active_slug ON village (slug) WHERE archived_at IS NULL;
      CREATE INDEX village_active_governorate ON village (lower(governorate), slug) WHERE archived_at IS NULL;
      CREATE INDEX village_active_created ON village (created_at, id) WHERE archived_at IS NULL;
      CREATE INDEX village_active_name ON village (lower(coalesce(name_en, name_ar)), id) WHERE archived_at IS NULL;

      CREATE TABLE village_name (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        village_id uuid NOT NULL REFERENCES village(id),
        source_id uuid REFERENCES source(id),
        kind text NOT NULL CHECK (kind IN ('ALTERNATIVE','TRANSLITERATION','FORMER','HISTORICAL')),
        name text NOT NULL,
        language text,
        status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
        version integer NOT NULL DEFAULT 1 CHECK (version > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        archived_at timestamptz
      );
      CREATE UNIQUE INDEX village_name_active_unique ON village_name
        (village_id, kind, lower(name), coalesce(lower(language), '')) WHERE archived_at IS NULL;

      CREATE TABLE population (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        village_id uuid NOT NULL REFERENCES village(id),
        source_id uuid NOT NULL REFERENCES source(id),
        value int NOT NULL CHECK (value >= 0),
        reference_year int NOT NULL CHECK (reference_year BETWEEN 1 AND 9999),
        reference_date date,
        status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
        version integer NOT NULL DEFAULT 1 CHECK (version > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        archived_at timestamptz,
        CHECK (reference_date IS NULL OR extract(year FROM reference_date) = reference_year)
      );
      CREATE UNIQUE INDEX population_active_claim ON population
        (village_id, reference_year, source_id) WHERE archived_at IS NULL;
      CREATE UNIQUE INDEX population_active_verified ON population
        (village_id, reference_year) WHERE status = 'VERIFIED' AND archived_at IS NULL;

      CREATE TABLE knowledge_entry (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        village_id uuid NOT NULL REFERENCES village(id),
        source_id uuid REFERENCES source(id),
        category text NOT NULL,
        kind text NOT NULL,
        title text NOT NULL,
        description text,
        event_date date,
        status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
        version integer NOT NULL DEFAULT 1 CHECK (version > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        archived_at timestamptz,
        CHECK (
          (category = 'HISTORY' AND kind = 'EVENT') OR
          (category = 'HERITAGE' AND kind IN ('FOOD','CRAFT','CULTURAL_PRACTICE')) OR
          (category = 'LANDMARK' AND kind IN ('ARCHAEOLOGICAL','RELIGIOUS','TRADITIONAL_BUILDING','SPRING','VIEWPOINT','OTHER_LANDMARK')) OR
          (category = 'ECONOMY' AND kind IN ('AGRICULTURAL_PRODUCT','CROP','LOCAL_CRAFT','INDUSTRY','ECONOMIC_ACTIVITY')) OR
          (category = 'FACILITY' AND kind IN ('SCHOOL','CLINIC','LIBRARY','COMMUNITY_CENTER','PARK','SPORTS_FACILITY'))
        ),
        CHECK (event_date IS NULL OR category = 'HISTORY')
      );
      CREATE INDEX knowledge_active_category ON knowledge_entry
        (village_id, category, created_at, id) WHERE archived_at IS NULL;

      CREATE TABLE nearby_place (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        village_id uuid NOT NULL REFERENCES village(id),
        target_village_id uuid REFERENCES village(id),
        source_id uuid REFERENCES source(id),
        kind text NOT NULL CHECK (kind IN ('VILLAGE','CITY','OTHER')),
        name text NOT NULL,
        relationship text NOT NULL,
        distance_km double precision CHECK (distance_km >= 0 AND distance_km < 'Infinity'),
        status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
        version integer NOT NULL DEFAULT 1 CHECK (version > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        archived_at timestamptz,
        CHECK (target_village_id IS NULL OR (kind = 'VILLAGE' AND target_village_id <> village_id))
      );

      CREATE INDEX village_name_parent ON village_name (village_id, created_at, id) WHERE archived_at IS NULL;
      CREATE INDEX knowledge_parent ON knowledge_entry (village_id, created_at, id) WHERE archived_at IS NULL;
      CREATE INDEX nearby_parent ON nearby_place (village_id, created_at, id) WHERE archived_at IS NULL;
      CREATE INDEX nearby_target ON nearby_place (target_village_id) WHERE target_village_id IS NOT NULL;

      CREATE TABLE audit_event (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        village_id uuid NOT NULL REFERENCES village(id),
        actor_id uuid NOT NULL REFERENCES account(id),
        entity_id uuid NOT NULL,
        resource text NOT NULL,
        action text NOT NULL CHECK (action IN ('CREATE','UPDATE','VERIFY','REJECT','ARCHIVE')),
        before jsonb,
        after jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_event_village ON audit_event (village_id, created_at DESC, id DESC);
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      "DROP TABLE audit_event, nearby_place, knowledge_entry, population, village_name, village, source, account",
    );
  }
}
