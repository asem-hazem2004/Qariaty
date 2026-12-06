import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

export enum Role {
  ADMIN = "ADMIN",
  EDITOR = "EDITOR",
  VERIFIER = "VERIFIER",
  VIEWER = "VIEWER",
}
export enum Status {
  PENDING = "PENDING",
  VERIFIED = "VERIFIED",
  REJECTED = "REJECTED",
}
export enum SourceType {
  BOOK = "BOOK",
  ARTICLE = "ARTICLE",
  WEBSITE = "WEBSITE",
  ARCHIVE = "ARCHIVE",
  REPORT = "REPORT",
  INTERVIEW = "INTERVIEW",
  OTHER = "OTHER",
}
export enum NameKind {
  ALTERNATIVE = "ALTERNATIVE",
  TRANSLITERATION = "TRANSLITERATION",
  FORMER = "FORMER",
  HISTORICAL = "HISTORICAL",
}
export enum PlaceKind {
  VILLAGE = "VILLAGE",
  CITY = "CITY",
  OTHER = "OTHER",
}
export enum Category {
  HISTORY = "HISTORY",
  HERITAGE = "HERITAGE",
  LANDMARK = "LANDMARK",
  ECONOMY = "ECONOMY",
  FACILITY = "FACILITY",
}
export const entryKinds = {
  [Category.HISTORY]: ["EVENT"],
  [Category.HERITAGE]: ["FOOD", "CRAFT", "CULTURAL_PRACTICE"],
  [Category.LANDMARK]: [
    "ARCHAEOLOGICAL",
    "RELIGIOUS",
    "TRADITIONAL_BUILDING",
    "SPRING",
    "VIEWPOINT",
    "OTHER_LANDMARK",
  ],
  [Category.ECONOMY]: [
    "AGRICULTURAL_PRODUCT",
    "CROP",
    "LOCAL_CRAFT",
    "INDUSTRY",
    "ECONOMIC_ACTIVITY",
  ],
  [Category.FACILITY]: [
    "SCHOOL",
    "CLINIC",
    "LIBRARY",
    "COMMUNITY_CENTER",
    "PARK",
    "SPORTS_FACILITY",
  ],
} as const;
export const allEntryKinds = Object.values(entryKinds).flat();
export type EntryKind = (typeof allEntryKinds)[number];

@Entity("account")
export class Account {
  @PrimaryGeneratedColumn("uuid") id!: string;
  @Column("text") email!: string;
  @Column("text", { name: "password_hash", select: false })
  passwordHash!: string;
  @Column("text") role!: Role;
  @Column("boolean") active!: boolean;
  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}

@Entity("source")
export class Source {
  @PrimaryGeneratedColumn("uuid") id!: string;
  @Column("text") title!: string;
  @Column("text") citation!: string;
  @Column("text", { name: "source_type", default: SourceType.OTHER })
  sourceType!: SourceType;
  @Column("text", { nullable: true }) publisher!: string | null;
  @Column("text", { nullable: true }) url!: string | null;
  @Column("text", { nullable: true }) language!: string | null;
  @Column("date", { name: "publication_date", nullable: true })
  publicationDate!: string | null;
  @Column("date", { name: "access_date", nullable: true })
  accessDate!: string | null;
  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}

export abstract class Tracked {
  @PrimaryGeneratedColumn("uuid") id!: string;
  @Column("text", { default: Status.PENDING }) status!: Status;
  @Column("integer", { default: 1 }) version!: number;
  @Column("uuid", { name: "reviewed_by", nullable: true })
  reviewedBy!: string | null;
  @Column("timestamptz", { name: "reviewed_at", nullable: true })
  reviewedAt!: Date | null;
  @Column("text", { name: "rejection_reason", nullable: true })
  rejectionReason!: string | null;
  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
  @Column("timestamptz", { name: "archived_at", nullable: true })
  archivedAt!: Date | null;
}

@Entity("village")
export class Village extends Tracked {
  @Column("text") slug!: string;
  @Column("text", { name: "name_ar" }) nameAr!: string;
  @Column("text", { name: "name_en", nullable: true }) nameEn!: string | null;
  @Column("text", { name: "name_origin", nullable: true }) nameOrigin!:
    string | null;
  @Column("text") governorate!: string;
  @Column("text", { nullable: true }) municipality!: string | null;
  @Column("text", { name: "location_description", nullable: true })
  locationDescription!: string | null;
  @Column("text", { name: "historical_overview", nullable: true })
  historicalOverview!: string | null;
  @Column("double precision", { nullable: true }) latitude!: number | null;
  @Column("double precision", { nullable: true }) longitude!: number | null;
  @Column("double precision", { name: "elevation_m", nullable: true })
  elevationM!: number | null;
  @Column("double precision", { name: "land_area_km2", nullable: true })
  landAreaKm2!: number | null;
  @Column("uuid", { name: "source_id", nullable: true }) sourceId!:
    string | null;
}

export abstract class VillageChild extends Tracked {
  @Column("uuid", { name: "village_id" }) villageId!: string;
  @Column("uuid", { name: "source_id", nullable: true }) sourceId!:
    string | null;
}

@Entity("village_name")
export class VillageName extends VillageChild {
  @Column("text") kind!: NameKind;
  @Column("text") name!: string;
  @Column("text", { nullable: true }) language!: string | null;
}

@Entity("population")
export class Population extends VillageChild {
  @Column("integer") value!: number;
  @Column("integer", { name: "reference_year" }) referenceYear!: number;
  @Column("date", { name: "reference_date", nullable: true }) referenceDate!:
    string | null;
}

@Entity("knowledge_entry")
export class KnowledgeEntry extends VillageChild {
  @Column("text") category!: Category;
  @Column("text") kind!: EntryKind;
  @Column("text") title!: string;
  @Column("text", { nullable: true }) description!: string | null;
  @Column("date", { name: "event_date", nullable: true }) eventDate!:
    string | null;
}

@Entity("nearby_place")
export class NearbyPlace extends VillageChild {
  @Column("uuid", { name: "target_village_id", nullable: true })
  targetVillageId!: string | null;
  @Column("text") kind!: PlaceKind;
  @Column("text") name!: string;
  @Column("text") relationship!: string;
  @Column("double precision", { name: "distance_km", nullable: true })
  distanceKm!: number | null;
}

export type AuditAction = "CREATE" | "UPDATE" | "VERIFY" | "REJECT" | "ARCHIVE";

@Entity("audit_event")
export class AuditEvent {
  @PrimaryGeneratedColumn("uuid") id!: string;
  @Column("uuid", { name: "village_id", nullable: true })
  villageId!: string | null;
  @Column("uuid", { name: "actor_id" }) actorId!: string;
  @Column("uuid", { name: "entity_id" }) entityId!: string;
  @Column("text") resource!: string;
  @Column("text") action!: AuditAction;
  @Column("text", { nullable: true }) reason!: string | null;
  @Column("jsonb", { nullable: true }) before!: object | null;
  @Column("jsonb") after!: object;
  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}
export const entities = [
  Account,
  Source,
  Village,
  VillageName,
  Population,
  KnowledgeEntry,
  NearbyPlace,
  AuditEvent,
];
