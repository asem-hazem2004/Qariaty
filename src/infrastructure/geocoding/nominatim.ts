import { Logger } from "@nestjs/common";
import { z } from "zod";
import { Settings } from "../../config/settings";

export interface Candidate {
  displayName: string;
  latitude: number;
  longitude: number;
}
export interface GeocodeResult {
  available: boolean;
  attribution: string;
  candidates: Candidate[];
  reason?:
    | "disabled"
    | "busy"
    | "provider_unavailable"
    | "rate_limited"
    | "invalid_response";
}
export interface Geocoder {
  lookup(query: string): Promise<GeocodeResult>;
}
export const GEOCODER = Symbol("GEOCODER");

const attribution =
  "© OpenStreetMap contributors (https://www.openstreetmap.org/copyright)";
const resultSchema = z
  .array(
    z.object({
      display_name: z.string().trim().min(1),
      lat: z
        .string()
        .trim()
        .min(1)
        .transform(Number)
        .pipe(z.number().finite().min(-90).max(90)),
      lon: z
        .string()
        .trim()
        .min(1)
        .transform(Number)
        .pipe(z.number().finite().min(-180).max(180)),
    }),
  )
  .max(10);
const retryStatuses = new Set([408, 500, 502, 503, 504]);
const httpDatePattern =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/;

export class Nominatim implements Geocoder {
  private readonly logger: Pick<Logger, "warn">;
  private readonly cache = new Map<
    string,
    { expiresAt: number; result: GeocodeResult }
  >();
  private active?: { key: string; request: Promise<GeocodeResult> };
  private nextRequest = 0;

  constructor(
    private readonly settings: Settings,
    private readonly request: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
    private readonly wait = (ms: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, ms)),
    logger: Pick<Logger, "warn"> = new Logger(Nominatim.name),
  ) {
    this.logger = logger;
  }

  lookup(query: string): Promise<GeocodeResult> {
    const key = query
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now())
      return Promise.resolve(cached.result);
    if (cached) this.cache.delete(key);
    const userAgent = this.settings.GEOCODER_USER_AGENT;
    if (!userAgent) return Promise.resolve(this.unavailable("disabled"));
    if (this.active?.key === key) return this.active.request;
    if (this.active || this.now() < this.nextRequest)
      return Promise.resolve(this.unavailable("busy"));

    const request = this.fetchCandidates(query, userAgent)
      .then((result) => {
        if (result.available) this.save(key, result);
        return result;
      })
      .finally(() => {
        this.active = undefined;
      });
    this.active = { key, request };
    return request;
  }

  private async fetchCandidates(
    query: string,
    userAgent: string,
  ): Promise<GeocodeResult> {
    const url = new URL(this.settings.GEOCODER_URL);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "5");

    for (
      let attempt = 0;
      attempt <= this.settings.GEOCODER_MAX_RETRIES;
      attempt++
    ) {
      this.nextRequest = Math.max(
        this.nextRequest,
        this.now() + this.settings.GEOCODER_INTERVAL_MS,
      );
      let response: Response;
      try {
        response = await this.request(url, {
          headers: {
            "User-Agent": userAgent,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(this.settings.GEOCODER_TIMEOUT_MS),
          redirect: "error",
        });
      } catch (error) {
        const failure = this.requestFailure(error);
        if (failure.retryable && attempt < this.settings.GEOCODER_MAX_RETRIES) {
          this.logger.warn(
            `Nominatim ${failure.kind}; retry ${attempt + 1}/${this.settings.GEOCODER_MAX_RETRIES}`,
          );
          await this.waitBeforeRetry(attempt);
          continue;
        }
        this.logger.warn(`Nominatim ${failure.kind}; returning unavailable`);
        return this.unavailable("provider_unavailable");
      }

      if (response.status === 429) {
        this.applyCooldown(response.headers.get("retry-after"));
        this.logger.warn("Nominatim rate limited the request (HTTP 429)");
        await this.discard(response);
        return this.unavailable("rate_limited");
      }

      if (!response.ok) {
        const retryAfter = response.headers.get("retry-after");
        if (retryAfter && retryStatuses.has(response.status)) {
          this.applyCooldown(retryAfter);
          this.logger.warn(
            `Nominatim returned HTTP ${response.status} with Retry-After; cooldown applied`,
          );
          await this.discard(response);
          return this.unavailable("provider_unavailable");
        }

        await this.discard(response);
        if (
          retryStatuses.has(response.status) &&
          attempt < this.settings.GEOCODER_MAX_RETRIES
        ) {
          this.logger.warn(
            `Nominatim returned HTTP ${response.status}; retry ${attempt + 1}/${this.settings.GEOCODER_MAX_RETRIES}`,
          );
          await this.waitBeforeRetry(attempt);
          continue;
        }
        this.logger.warn(
          `Nominatim returned HTTP ${response.status}; returning unavailable`,
        );
        return this.unavailable("provider_unavailable");
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        this.logger.warn("Nominatim returned malformed JSON");
        return this.unavailable("invalid_response");
      }
      const parsed = resultSchema.safeParse(payload);
      if (!parsed.success) {
        this.logger.warn("Nominatim returned an invalid geocoding response");
        return this.unavailable("invalid_response");
      }
      return {
        available: true,
        attribution,
        candidates: parsed.data.slice(0, 5).map((row) => ({
          displayName: row.display_name,
          latitude: row.lat,
          longitude: row.lon,
        })),
      };
    }
    return this.unavailable("provider_unavailable");
  }

  private requestFailure(error: unknown): {
    kind: "network failure" | "request timeout" | "request error";
    retryable: boolean;
  } {
    if (error instanceof TypeError) {
      return { kind: "network failure", retryable: true };
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "name" in error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      return { kind: "request timeout", retryable: true };
    }
    return { kind: "request error", retryable: false };
  }

  private async waitBeforeRetry(attempt: number): Promise<void> {
    const backoff = Math.min(
      this.settings.GEOCODER_RETRY_MAX_MS,
      this.settings.GEOCODER_RETRY_BASE_MS * 2 ** attempt,
    );
    await this.wait(Math.max(backoff, this.nextRequest - this.now()));
  }

  private applyCooldown(header: string | null): void {
    const now = this.now();
    const value = header?.trim();
    let retryAt = NaN;
    if (value && /^\d+$/.test(value)) {
      retryAt = now + Number(value) * 1000;
    } else if (value && httpDatePattern.test(value)) {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed) && new Date(parsed).toUTCString() === value) {
        retryAt = parsed;
      }
    }
    this.nextRequest = Math.max(
      this.nextRequest,
      Number.isFinite(retryAt) ? retryAt : now + 60000,
    );
  }

  private async discard(response: Response): Promise<void> {
    try {
      await response.body?.cancel();
    } catch {
      this.logger.warn("Could not discard Nominatim error response body");
    }
  }

  private save(key: string, result: GeocodeResult): void {
    if (this.cache.size >= this.settings.GEOCODER_CACHE_SIZE) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, {
      expiresAt: this.now() + this.settings.GEOCODER_CACHE_TTL_SECONDS * 1000,
      result,
    });
  }

  private unavailable(reason: GeocodeResult["reason"]): GeocodeResult {
    return { available: false, attribution, candidates: [], reason };
  }
}
