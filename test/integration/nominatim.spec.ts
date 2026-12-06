import { randomBytes } from "node:crypto";
import { Settings, readSettings } from "../../src/config/settings";
import {
  GeocodeResult,
  Nominatim,
} from "../../src/infrastructure/geocoding/nominatim";

const startTime = 1_700_000_000_000;
const validRows = [
  {
    display_name: "Jifna, Ramallah and al-Bireh, Palestine",
    lat: "31.951",
    lon: "35.204",
  },
];

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    ...readSettings({
      DATABASE_URL: "postgresql://qaryati:local-only@localhost/qaryati",
      JWT_SECRET: randomBytes(32).toString("hex"),
      GEOCODER_USER_AGENT:
        "QaryatiIntegrationTest/1.0 (contact: geocoding@qaryati.invalid)",
    }),
    ...overrides,
  };
}

function response(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function harness(
  responses: Array<Response | Error>,
  overrides: Partial<Settings> = {},
) {
  let now = startTime;
  const waits: number[] = [];
  const requestTimes: number[] = [];
  const logger = { warn: jest.fn() };
  const request = jest.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (!(input instanceof URL) || !init?.signal) {
        throw new Error("Nominatim request options were not configured");
      }
      requestTimes.push(now);
      const next = responses.shift();
      if (!(next instanceof Response)) {
        if (next) throw next;
        throw new Error("No mocked response remains");
      }
      return next;
    },
  );
  const wait = async (ms: number) => {
    waits.push(ms);
    now += ms;
  };
  const geocoder = new Nominatim(
    makeSettings(overrides),
    request as unknown as typeof fetch,
    () => now,
    wait,
    logger,
  );
  return {
    geocoder,
    logger,
    request,
    requestTimes,
    waits,
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("Nominatim integration boundary", () => {
  it("retries DNS resolution failures without exposing provider details", async () => {
    const dnsCause = Object.assign(
      new Error("getaddrinfo ENOTFOUND nominatim.openstreetmap.org"),
      { code: "ENOTFOUND" },
    );
    const dnsFailure = Object.assign(new TypeError("fetch failed"), {
      cause: dnsCause,
    });
    const client = harness([dnsFailure, response(validRows)]);

    await expect(client.geocoder.lookup("Jifna")).resolves.toMatchObject({
      available: true,
    });
    expect(client.request).toHaveBeenCalledTimes(2);
    expect(client.waits).toEqual([1200]);
    expect(client.logger.warn).toHaveBeenCalledWith(
      "Nominatim network failure; retry 1/2",
    );
  });

  it("sends the configured User-Agent, timeout signal and expected search parameters", async () => {
    const client = harness([response(validRows)]);
    const result = await client.geocoder.lookup("Jifna");
    const [url, options] = client.request.mock.calls[0];

    expect(result.available).toBe(true);
    expect(url).toBeInstanceOf(URL);
    expect((url as URL).searchParams.get("q")).toBe("Jifna");
    expect((url as URL).searchParams.get("format")).toBe("jsonv2");
    expect((url as URL).searchParams.get("limit")).toBe("5");
    expect(options?.headers).toEqual(
      expect.objectContaining({
        "User-Agent":
          "QaryatiIntegrationTest/1.0 (contact: geocoding@qaryati.invalid)",
      }),
    );
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.redirect).toBe("error");
  });

  it.each([
    ["missing", undefined],
    ["malformed", "retry later"],
    ["invalid", "-5"],
  ])(
    "uses the default cooldown for a %s Retry-After header",
    async (_kind, retryAfter) => {
      const headers: Record<string, string> = {};
      if (retryAfter !== undefined) headers["retry-after"] = retryAfter;
      const client = harness([response({}, 429, headers), response(validRows)]);

      expect((await client.geocoder.lookup("Jifna")).reason).toBe(
        "rate_limited",
      );
      client.advance(59999);
      expect((await client.geocoder.lookup("Birzeit")).reason).toBe("busy");
      client.advance(1);
      expect((await client.geocoder.lookup("Birzeit")).available).toBe(true);
      expect(client.request).toHaveBeenCalledTimes(2);
    },
  );

  it("returns an empty successful result and caches it", async () => {
    const client = harness([response([])]);

    await expect(client.geocoder.lookup("Nowhere")).resolves.toMatchObject({
      available: true,
      candidates: [],
    });
    await client.geocoder.lookup("nowhere");

    expect(client.request).toHaveBeenCalledTimes(1);
  });

  it("coalesces identical in-flight lookups and marks other concurrent queries busy", async () => {
    let resolveResponse!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    });
    const request = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(input).toBeInstanceOf(URL);
        expect(init?.signal).toBeDefined();
        return pending;
      },
    );
    const logger = { warn: jest.fn() };
    const geocoder = new Nominatim(
      makeSettings(),
      request as unknown as typeof fetch,
      () => startTime,
      async () => undefined,
      logger,
    );

    const first = geocoder.lookup("Jifna");
    const duplicate = geocoder.lookup("  jifna ");
    const other = await geocoder.lookup("Birzeit");
    resolveResponse(response(validRows));

    expect(request).toHaveBeenCalledTimes(1);
    expect(other.reason).toBe("busy");
    await expect(first).resolves.toEqual(await duplicate);
  });

  it("expires cached results and fetches them again after the TTL", async () => {
    const client = harness(
      [response(validRows), response([{ ...validRows[0], lat: "32.1" }])],
      { GEOCODER_CACHE_TTL_SECONDS: 2 },
    );

    await client.geocoder.lookup("Jifna");
    client.advance(1999);
    await client.geocoder.lookup("Jifna");
    expect(client.request).toHaveBeenCalledTimes(1);

    client.advance(1);
    const refreshed = await client.geocoder.lookup("Jifna");
    expect(refreshed.candidates[0].latitude).toBe(32.1);
    expect(client.request).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["missing display name", [{ lat: "31.9", lon: "35.2" }]],
    ["empty display name", [{ display_name: " ", lat: "31.9", lon: "35.2" }]],
    ["missing latitude", [{ display_name: "Place", lon: "35.2" }]],
    ["missing longitude", [{ display_name: "Place", lat: "31.9" }]],
    [
      "non-numeric latitude",
      [{ display_name: "Place", lat: "north", lon: "35.2" }],
    ],
    [
      "latitude outside range",
      [{ display_name: "Place", lat: "90.1", lon: "35.2" }],
    ],
    [
      "longitude outside range",
      [{ display_name: "Place", lat: "31.9", lon: "180.1" }],
    ],
    ["unexpected response structure", { error: "bad response" }],
  ])(
    "rejects %s without caching it as a valid result",
    async (_label, payload) => {
      const client = harness([response(payload), response(validRows)]);

      const first = await client.geocoder.lookup("Invalid place");
      expect(first).toMatchObject({
        available: false,
        candidates: [],
        reason: "invalid_response",
      });
      client.advance(1100);
      const second = await client.geocoder.lookup("Invalid place");
      expect(second.available).toBe(true);
      expect(client.request).toHaveBeenCalledTimes(2);
    },
  );

  it("handles malformed JSON as an invalid provider response", async () => {
    const malformed = new Response("{", { status: 200 });
    const client = harness([malformed]);

    await expect(client.geocoder.lookup("Jifna")).resolves.toMatchObject({
      available: false,
      candidates: [],
      reason: "invalid_response",
    });
    expect(client.logger.warn).toHaveBeenCalledWith(
      "Nominatim returned malformed JSON",
    );
  });

  it("does not cache failed HTTP requests", async () => {
    const client = harness([
      response({ message: "bad query" }, 400),
      response(validRows),
    ]);

    const result = await client.geocoder.lookup("Jifna");
    expect(result.reason).toBe("provider_unavailable");
    expect(client.request).toHaveBeenCalledTimes(1);
    expect(client.waits).toHaveLength(0);

    client.advance(1100);
    await expect(client.geocoder.lookup("Jifna")).resolves.toMatchObject({
      available: true,
    });
    expect(client.request).toHaveBeenCalledTimes(2);
  });

  it("retries explicit HTTP 500 responses", async () => {
    const client = harness([response({}, 500), response(validRows)]);

    await expect(client.geocoder.lookup("Jifna")).resolves.toMatchObject({
      available: true,
    });
    expect(client.request).toHaveBeenCalledTimes(2);
    expect(client.waits).toEqual([1200]);
  });

  it("keeps retry requests at least the configured minimum interval apart", async () => {
    const client = harness([response({}, 500), response(validRows)], {
      GEOCODER_INTERVAL_MS: 2500,
      GEOCODER_RETRY_BASE_MS: 100,
    });

    await expect(client.geocoder.lookup("Jifna")).resolves.toMatchObject({
      available: true,
    });

    expect(client.waits).toEqual([2500]);
    expect(client.requestTimes).toEqual([startTime, startTime + 2500]);
  });

  it("uses exponential backoff for retryable server failures", async () => {
    const client = harness(
      [response({}, 503), response({}, 502), response(validRows)],
      {
        GEOCODER_INTERVAL_MS: 1000,
        GEOCODER_RETRY_BASE_MS: 1200,
        GEOCODER_RETRY_MAX_MS: 10000,
      },
    );

    const result = await client.geocoder.lookup("Jifna");
    expect(result.available).toBe(true);
    expect(client.request).toHaveBeenCalledTimes(3);
    expect(client.waits).toEqual([1200, 2400]);
  });

  it("stops after the configured retry limit", async () => {
    const client = harness(
      [
        response({}, 503),
        response({}, 503),
        response({}, 503),
        response(validRows),
      ],
      { GEOCODER_MAX_RETRIES: 2 },
    );

    const result = await client.geocoder.lookup("Jifna");
    expect(result.reason).toBe("provider_unavailable");
    expect(client.request).toHaveBeenCalledTimes(3);
    expect(client.waits).toEqual([1200, 2400]);
  });

  it("retries network errors and timeout failures without leaking exceptions", async () => {
    const timeout = new DOMException("request timed out", "TimeoutError");
    const client = harness([
      new TypeError("fetch failed"),
      timeout,
      response(validRows),
    ]);

    await expect(client.geocoder.lookup("Jifna")).resolves.toMatchObject({
      available: true,
    });
    expect(client.request).toHaveBeenCalledTimes(3);
    expect(client.waits).toEqual([1200, 2400]);
    expect(client.logger.warn).toHaveBeenCalledWith(
      "Nominatim network failure; retry 1/2",
    );
    expect(client.logger.warn).toHaveBeenCalledWith(
      "Nominatim request timeout; retry 2/2",
    );
  });

  it("uses the abort signal timeout and degrades when the request times out", async () => {
    const request = jest.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason),
            { once: true },
          );
        }),
    );
    const geocoder = new Nominatim(
      makeSettings({
        GEOCODER_TIMEOUT_MS: 100,
        GEOCODER_MAX_RETRIES: 0,
      }),
      request as unknown as typeof fetch,
      () => startTime,
      async () => undefined,
      { warn: jest.fn() },
    );

    await expect(geocoder.lookup("Slow place")).resolves.toMatchObject({
      available: false,
      reason: "provider_unavailable",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("honors delta-seconds Retry-After and suppresses requests during cooldown", async () => {
    const client = harness([
      response({}, 429, { "retry-after": "5" }),
      response(validRows),
    ]);

    const limited = await client.geocoder.lookup("Jifna");
    expect(limited.reason).toBe("rate_limited");
    await expect(client.geocoder.lookup("Birzeit")).resolves.toMatchObject({
      available: false,
      reason: "busy",
    });
    expect(client.request).toHaveBeenCalledTimes(1);

    client.advance(5000);
    expect((await client.geocoder.lookup("Birzeit")).available).toBe(true);
    expect(client.request).toHaveBeenCalledTimes(2);
  });

  it("honors HTTP-date Retry-After values", async () => {
    const retryAt = new Date(startTime + 4000).toUTCString();
    const client = harness([
      response({}, 429, { "retry-after": retryAt }),
      response(validRows),
    ]);

    await client.geocoder.lookup("Jifna");
    client.advance(3999);
    expect((await client.geocoder.lookup("Birzeit")).reason).toBe("busy");
    client.advance(1);
    expect((await client.geocoder.lookup("Birzeit")).available).toBe(true);
    expect(client.request).toHaveBeenCalledTimes(2);
  });

  it("applies Retry-After on retryable server errors without retrying early", async () => {
    const client = harness([
      response({}, 503, { "retry-after": "3" }),
      response(validRows),
    ]);

    const unavailable = await client.geocoder.lookup("Jifna");
    expect(unavailable.reason).toBe("provider_unavailable");
    client.advance(2999);
    expect((await client.geocoder.lookup("Birzeit")).reason).toBe("busy");
    client.advance(1);
    expect((await client.geocoder.lookup("Birzeit")).available).toBe(true);
    expect(client.request).toHaveBeenCalledTimes(2);
  });

  it("returns a disabled fallback when no identifying User-Agent is configured", async () => {
    const client = harness([response(validRows)], {
      GEOCODER_USER_AGENT: undefined,
    });

    const result: GeocodeResult = await client.geocoder.lookup("Jifna");
    expect(result.reason).toBe("disabled");
    expect(client.request).not.toHaveBeenCalled();
  });

  it.each([
    "Qaryati/1.0",
    "Qaryati/1.0 (contact: not-a-contact)",
    "Qaryati/1.0 (contact: geocoding@example)",
    "Qaryati/1.0 (contact: geocoding@qaryati.invalid)\nInjected-Agent",
  ])("rejects a non-identifying User-Agent: %s", (userAgent) => {
    expect(() =>
      readSettings({
        DATABASE_URL: "postgresql://qaryati:local-only@localhost/qaryati",
        JWT_SECRET: randomBytes(32).toString("hex"),
        GEOCODER_USER_AGENT: userAgent,
      }),
    ).toThrow(/GEOCODER_USER_AGENT/);
  });

  it("trims and accepts an application-identifying User-Agent with contact info", () => {
    const settings = readSettings({
      DATABASE_URL: "postgresql://qaryati:local-only@localhost/qaryati",
      JWT_SECRET: randomBytes(32).toString("hex"),
      GEOCODER_USER_AGENT:
        "  Qaryati/1.0 (contact: geocoding@qaryati.invalid)  ",
    });

    expect(settings.GEOCODER_USER_AGENT).toBe(
      "Qaryati/1.0 (contact: geocoding@qaryati.invalid)",
    );
  });
});
