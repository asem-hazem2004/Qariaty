import { BadRequestException, ConflictException } from "@nestjs/common";
import { PopulationInput, VillageInput } from "./village.dto";
import {
  entryKinds,
  KnowledgeEntry,
  NearbyPlace,
  PlaceKind,
  Status,
  Tracked,
} from "../../database/models";

export function checkCoordinates(
  value: Pick<VillageInput, "latitude" | "longitude">,
): void {
  if ((value.latitude == null) !== (value.longitude == null)) {
    throw new BadRequestException(
      "Latitude and longitude must be supplied or cleared together",
    );
  }
}

export function checkPopulation(
  value: Pick<PopulationInput, "referenceYear" | "referenceDate">,
): void {
  if (value.referenceYear > new Date().getUTCFullYear()) {
    throw new BadRequestException(
      "Population reference year cannot be in the future",
    );
  }
  if (
    value.referenceDate &&
    (Number(value.referenceDate.slice(0, 4)) !== value.referenceYear ||
      value.referenceDate > new Date().toISOString().slice(0, 10))
  ) {
    throw new BadRequestException(
      "Population reference date must be in the reference year and cannot be in the future",
    );
  }
}

export function checkEntry(
  value: Pick<KnowledgeEntry, "category" | "kind" | "eventDate">,
): void {
  const allowed: readonly string[] = entryKinds[value.category];
  if (!allowed.includes(value.kind))
    throw new BadRequestException("Kind does not belong to the category");
  if (value.eventDate && value.category !== "HISTORY") {
    throw new BadRequestException(
      "Only historical events can have an event date",
    );
  }
}

export function checkNearby(
  villageId: string,
  value: Pick<NearbyPlace, "targetVillageId" | "kind">,
): void {
  if (
    value.targetVillageId &&
    (value.kind !== PlaceKind.VILLAGE ||
      value.targetVillageId.toLowerCase() === villageId.toLowerCase())
  ) {
    throw new BadRequestException("A linked place must be a different village");
  }
}

export function checkVersion(entity: Tracked, version: number): void {
  if (entity.version !== version)
    throw new ConflictException(
      "Version is stale; reload the resource and retry",
    );
}

export function checkReview(
  entity: { status: Status; sourceId?: string | null },
  status: Status,
): void {
  if (entity.status === status)
    throw new ConflictException(
      "Resource already has the requested review status",
    );
  if (status === Status.VERIFIED && entity.status === Status.REJECTED) {
    throw new ConflictException(
      "Rejected resources must be edited and resubmitted before verification",
    );
  }
}
