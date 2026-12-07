import { readSettings } from "../../src/config/settings";
import { Nominatim } from "../../src/infrastructure/geocoding/nominatim";
import { randomBytes } from "node:crypto";

function settings() {
  return readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qaryati_test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    GEOCODER_USER_AGENT: "Qaryati/1.0 (contact: test@example.test)",
  });
}

describe("Nominatim", () => {
  beforeEach(() => jest.clearAllMocks());

  it("should return parsed candidates and cache normalized queries", async () => {
    const response = new Response(
      JSON.stringify([
        { display_name: "Jifna, Palestine", lat: "32.015", lon: "35.208" },
      ]),
      { status: 200, headers: { "content-type": "application/json" } },
    );
    const request = jest.fn().mockResolvedValue(response);
    const provider = new Nominatim(
      settings(),
      request as typeof fetch,
      () => 1000,
      async () => undefined,
    );

    await expect(provider.lookup("  Jifna  ")).resolves.toMatchObject({
      available: true,
      candidates: [
        {
          displayName: "Jifna, Palestine",
          latitude: 32.015,
          longitude: 35.208,
        },
      ],
    });
    await provider.lookup("jifna");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("should return disabled when no user agent is configured", async () => {
    const disabledSettings = readSettings({
      NODE_ENV: "test",
      DATABASE_URL: "postgres://localhost/qaryati_test",
      JWT_SECRET: randomBytes(32).toString("hex"),
      GEOCODER_USER_AGENT: "",
    });
    const provider = new Nominatim(disabledSettings);

    await expect(provider.lookup("Jifna")).resolves.toMatchObject({
      available: false,
      reason: "disabled",
    });
  });

  it("should return invalid_response for malformed JSON", async () => {
    const response = new Response("{", { status: 200 });
    const provider = new Nominatim(
      settings(),
      jest.fn().mockResolvedValue(response) as typeof fetch,
    );

    await expect(provider.lookup("Jifna")).resolves.toMatchObject({
      available: false,
      reason: "invalid_response",
    });
  });

  it("should return busy while the provider is cooling down", async () => {
    const provider = new Nominatim(
      settings(),
      jest
        .fn()
        .mockResolvedValue(new Response("[]", { status: 200 })) as typeof fetch,
      () => 100,
    );
    await expect(provider.lookup("Jifna")).resolves.toMatchObject({
      available: true,
    });
    const result = await provider.lookup("Ramallah");
    expect(result.available).toBe(false);
    expect(result.reason).toBe("busy");
  });
});
