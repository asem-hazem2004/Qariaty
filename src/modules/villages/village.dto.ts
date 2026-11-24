import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PartialType,
} from "@nestjs/swagger";
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  IsDateString,
  IsIn,
} from "class-validator";
import { PageQuery, Trim } from "../../common/http";
import {
  allEntryKinds,
  Category,
  EntryKind,
  NameKind,
  PlaceKind,
  Status,
} from "../../database/models";

const nullableText = (maxLength: number) => ({
  type: String,
  maxLength,
  nullable: true,
});
const nullableNumber = (minimum?: number, maximum?: number) => ({
  type: Number,
  minimum,
  maximum,
  nullable: true,
});
const uuid = { type: String, format: "uuid" };
const date = { type: String, format: "date", nullable: true };

export const villageSorts = ["slug", "name", "newest"] as const;
export type VillageSort = (typeof villageSorts)[number];

export class VillageQuery extends PageQuery {
  @ApiPropertyOptional({
    minLength: 2,
    maxLength: 100,
    example: "Jifna",
    description:
      "Case-insensitive literal substring in current or active alternate names.",
  })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(2, 100)
  q?: string;

  @ApiPropertyOptional({ maxLength: 120, example: "Ramallah and al-Bireh" })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 120)
  governorate?: string;

  @ApiPropertyOptional({ enum: Status })
  @IsOptional()
  @IsEnum(Status)
  status?: Status;

  @ApiPropertyOptional({ enum: [...villageSorts], default: "slug" })
  @IsOptional()
  @IsIn(villageSorts)
  sort: VillageSort = "slug";
}

export class EntryQuery extends PageQuery {
  @ApiPropertyOptional({ enum: Category })
  @IsOptional()
  @IsEnum(Category)
  category?: Category;

  @ApiPropertyOptional({ enum: Status })
  @IsOptional()
  @IsEnum(Status)
  status?: Status;
}

export class VillageInput {
  @ApiProperty({
    example: "jifna",
    maxLength: 100,
    pattern: "^[a-z0-9]+(-[a-z0-9]+)*$",
  })
  @Trim()
  @IsString()
  @Length(1, 100)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  slug!: string;

  @ApiProperty({ example: "جفنا", maxLength: 200 })
  @Trim()
  @IsString()
  @Length(1, 200)
  nameAr!: string;

  @ApiPropertyOptional({ ...nullableText(200), example: "Jifna" })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 200)
  nameEn?: string | null;

  @ApiProperty({ example: "Ramallah and al-Bireh", maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120)
  governorate!: string;

  @ApiPropertyOptional(nullableText(200))
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 200)
  municipality?: string | null;

  @ApiPropertyOptional(nullableText(4000))
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 4000)
  nameOrigin?: string | null;

  @ApiPropertyOptional(nullableText(4000))
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 4000)
  locationDescription?: string | null;

  @ApiPropertyOptional(nullableText(12000))
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 12000)
  historicalOverview?: string | null;

  @ApiPropertyOptional(nullableNumber(-90, 90))
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional(nullableNumber(-180, 180))
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional(nullableNumber())
  @IsOptional()
  @IsNumber()
  elevationM?: number | null;

  @ApiPropertyOptional({ ...nullableNumber(0), exclusiveMinimum: true })
  @IsOptional()
  @IsNumber()
  @Min(Number.MIN_VALUE)
  landAreaKm2?: number | null;

  @ApiPropertyOptional({ ...uuid, nullable: true })
  @IsOptional()
  @IsUUID()
  sourceId?: string | null;
}

export class VersionInput {
  @ApiProperty({ example: 1, type: "integer", minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  version!: number;
}

export class VillageUpdate extends IntersectionType(
  PartialType(OmitType(VillageInput, ["slug"] as const), {
    skipNullProperties: false,
  }),
  VersionInput,
) {}

export class ReviewInput extends VersionInput {
  @ApiProperty({ enum: [Status.VERIFIED, Status.REJECTED] })
  @IsIn([Status.VERIFIED, Status.REJECTED])
  status!: Status.VERIFIED | Status.REJECTED;
}

class CitationInput {
  @ApiPropertyOptional({ ...uuid, nullable: true })
  @IsOptional()
  @IsUUID()
  sourceId?: string | null;
}

export class NameInput extends CitationInput {
  @ApiProperty({ enum: NameKind }) @IsEnum(NameKind) kind!: NameKind;
  @ApiProperty({ example: "Gifna", maxLength: 200 })
  @Trim()
  @IsString()
  @Length(1, 200)
  name!: string;
  @ApiPropertyOptional({ ...nullableText(35), example: "en" })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 35)
  language?: string | null;
}

export class PopulationInput {
  @ApiProperty(uuid) @IsUUID() sourceId!: string;
  @ApiProperty({
    type: "integer",
    example: 450,
    minimum: 0,
    maximum: 2147483647,
  })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  value!: number;
  @ApiProperty({ type: "integer", example: 1997, minimum: 1, maximum: 9999 })
  @IsInt()
  @Min(1)
  @Max(9999)
  referenceYear!: number;
  @ApiPropertyOptional({
    ...date,
    description: "Optional date in the reference year.",
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  referenceDate?: string | null;
}

export class EntryInput extends CitationInput {
  @ApiProperty({ enum: Category }) @IsEnum(Category) category!: Category;
  @ApiProperty({
    enum: allEntryKinds,
    description: "Must belong to the selected category.",
  })
  @IsIn(allEntryKinds)
  kind!: EntryKind;
  @ApiProperty({ maxLength: 200, example: "Oral history interview" })
  @Trim()
  @IsString()
  @Length(1, 200)
  title!: string;
  @ApiPropertyOptional(nullableText(12000))
  @Trim()
  @IsOptional()
  @IsString()
  @Length(1, 12000)
  description?: string | null;
  @ApiPropertyOptional({
    ...date,
    description: "Allowed for historical events.",
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  eventDate?: string | null;
}

export class NearbyInput extends CitationInput {
  @ApiProperty({ enum: PlaceKind }) @IsEnum(PlaceKind) kind!: PlaceKind;
  @ApiProperty({ maxLength: 200, example: "Birzeit" })
  @Trim()
  @IsString()
  @Length(1, 200)
  name!: string;
  @ApiProperty({ maxLength: 500, example: "To the north" })
  @Trim()
  @IsString()
  @Length(1, 500)
  relationship!: string;
  @ApiPropertyOptional({
    ...uuid,
    nullable: true,
    description: "An active village other than the current village.",
  })
  @IsOptional()
  @IsUUID()
  targetVillageId?: string | null;
  @ApiPropertyOptional(nullableNumber(0))
  @IsOptional()
  @IsNumber()
  @Min(0)
  distanceKm?: number | null;
}

export class NameUpdate extends IntersectionType(
  PartialType(NameInput, { skipNullProperties: false }),
  VersionInput,
) {}

export class PopulationUpdate extends IntersectionType(
  PartialType(PopulationInput, { skipNullProperties: false }),
  VersionInput,
) {}

export class EntryUpdate extends IntersectionType(
  PartialType(EntryInput, { skipNullProperties: false }),
  VersionInput,
) {}

export class NearbyUpdate extends IntersectionType(
  PartialType(NearbyInput, { skipNullProperties: false }),
  VersionInput,
) {}

class TrackingView {
  @ApiProperty(uuid) id!: string;
  @ApiProperty({ enum: Status }) status!: Status;
  @ApiProperty({ type: "integer", example: 1 }) version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  archivedAt!: Date | null;
}

class ChildTrackingView extends TrackingView {
  @ApiProperty(uuid) villageId!: string;
}

export class VillageView extends IntersectionType(VillageInput, TrackingView) {}
export class NameView extends IntersectionType(NameInput, ChildTrackingView) {}
export class PopulationView extends IntersectionType(
  PopulationInput,
  ChildTrackingView,
) {}
export class EntryView extends IntersectionType(
  EntryInput,
  ChildTrackingView,
) {}
export class NearbyView extends IntersectionType(
  NearbyInput,
  ChildTrackingView,
) {}

export class AuditView {
  @ApiProperty(uuid) id!: string;
  @ApiProperty(uuid) villageId!: string;
  @ApiProperty(uuid) actorId!: string;
  @ApiProperty(uuid) entityId!: string;
  @ApiProperty({ example: "population" }) resource!: string;
  @ApiProperty({ enum: ["CREATE", "UPDATE", "VERIFY", "REJECT", "ARCHIVE"] })
  action!: string;
  @ApiProperty({ type: "object", additionalProperties: true, nullable: true })
  before!: object | null;
  @ApiProperty({ type: "object", additionalProperties: true }) after!: object;
  @ApiProperty() createdAt!: Date;
}
