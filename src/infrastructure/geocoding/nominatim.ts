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
  reason?: "disabled" | "busy" | "provider_unavailable";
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
      display_name: z.string(),
      lat: z
        .string()
        .min(1)
        .transform(Number)
        .pipe(z.number().finite().min(-90).max(90)),
      lon: z
        .string()
        .min(1)
        .transform(Number)
        .pipe(z.number().finite().min(-180).max(180)),
    }),
  )
  .max(10);
const retryStatuses = [502, 503, 504];

export class Nominatim implements Geocoder {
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
  ) {}

  lookup(query: string): Promise<GeocodeResult> {
    const key = query.normalize("NFC").replace(/\s+/g, " ").toLowerCase();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now())
      return Promise.resolve(cached.result);
    if (cached) this.cache.delete(key);
    if (!this.settings.GEOCODER_USER_AGENT)
      return Promise.resolve(this.unavailable("disabled"));
    if (this.active?.key === key) return this.active.request;
    if (this.active || this.now() < this.nextRequest)
      return Promise.resolve(this.unavailable("busy"));

    const request = this.fetchCandidates(query)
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

  private async fetchCandidates(query: string): Promise<GeocodeResult> {
    const url = new URL(this.settings.GEOCODER_URL);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "5");

    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        this.nextRequest = this.now() + this.settings.GEOCODER_INTERVAL_MS;
        const response = await this.request(url, {
          headers: {
            "User-Agent": this.settings.GEOCODER_USER_AGENT!,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(this.settings.GEOCODER_TIMEOUT_MS),
          redirect: "error",
        });
        if (response.ok) {
          const rows = resultSchema.parse(await response.json());
          return {
            available: true,
            attribution,
            candidates: rows
              .slice(0, 5)
              .map((row) => ({
                displayName: row.display_name,
                latitude: row.lat,
                longitude: row.lon,
              })),
          };
        }
        await response.body?.cancel();
        const retryAfter = response.headers.get("retry-after");
        if (response.status === 429 || retryAfter) {
          this.applyCooldown(retryAfter);
          break;
        }
        if (attempt || !retryStatuses.includes(response.status)) break;
        await this.wait(Math.max(0, this.nextRequest - this.now()));
      }
    } catch {
      // Network, timeout, and invalid-provider payloads degrade consistently.
    }
    return this.unavailable("provider_unavailable");
  }

  private applyCooldown(header: string | null): void {
    const now = this.now();
    const retryAt =
      header && /^\d+$/.test(header)
        ? now + Number(header) * 1000
        : Date.parse(header ?? "");
    this.nextRequest = Math.max(
      this.nextRequest,
      Number.isFinite(retryAt) ? retryAt : now + 60000,
    );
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
