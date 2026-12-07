import { BadRequestException, ConflictException } from "@nestjs/common";
import { Category, PlaceKind, Status } from "../../src/database/models";
import {
  checkCoordinates,
  checkEntry,
  checkNearby,
  checkPopulation,
  checkReview,
  checkVersion,
} from "../../src/modules/villages/rules";

describe("village validation rules", () => {
  it("requires coordinates to be supplied or cleared together", () => {
    expect(() => checkCoordinates({ latitude: 31, longitude: null })).toThrow(
      BadRequestException,
    );
  });

  it("rejects future population years and mismatched future dates", () => {
    const futureYear = new Date().getUTCFullYear() + 1;
    expect(() =>
      checkPopulation({ referenceYear: futureYear, referenceDate: null }),
    ).toThrow(BadRequestException);
    expect(() =>
      checkPopulation({
        referenceYear: 2020,
        referenceDate: "2021-01-01",
      }),
    ).toThrow(BadRequestException);
  });

  it("validates knowledge entry kinds and historical event dates", () => {
    expect(() =>
      checkEntry({
        category: Category.HISTORY,
        kind: "FOOD",
        eventDate: null,
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      checkEntry({
        category: Category.HERITAGE,
        kind: "FOOD",
        eventDate: "1945-01-01",
      }),
    ).toThrow(BadRequestException);
  });

  it("rejects invalid nearby-place links and stale versions", () => {
    expect(() =>
      checkNearby("abc", {
        targetVillageId: "abc",
        kind: PlaceKind.VILLAGE,
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      checkNearby("abc", {
        targetVillageId: "def",
        kind: PlaceKind.OTHER,
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      checkVersion(
        { version: 2 } as Parameters<typeof checkVersion>[0],
        1,
      ),
    ).toThrow(ConflictException);
  });

  it("rejects duplicate or invalid review transitions", () => {
    expect(() =>
      checkReview({ status: Status.PENDING }, Status.PENDING),
    ).toThrow(ConflictException);
    expect(() =>
      checkReview({ status: Status.REJECTED }, Status.VERIFIED),
    ).toThrow(ConflictException);
  });
});
