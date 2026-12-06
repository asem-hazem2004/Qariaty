import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { z } from "zod";

const int = (fallback: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const isHttpOrigin = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.origin === value
    );
  } catch {
    return false;
  }
};

const userAgentPattern =
  /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._+-]*)?\s+\([^)]*(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|https:\/\/[^\s)]+)[^)]*\)$/i;

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: int(3000, 1, 65535),
  DATABASE_URL: z
    .string()
    .url()
    .regex(/^postgres(?:ql)?:\/\//),
  DB_POOL_SIZE: int(10, 1, 100),
  JWT_SECRET: z.string().min(32),
  JWT_TTL_SECONDS: int(900, 60, 86400),
  BCRYPT_ROUNDS: int(12, 10, 15),
  CORS_ORIGINS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().url().refine(isHttpOrigin))),
  TRUST_PROXY_HOPS: int(0, 0, 10),
  RATE_LIMIT: int(180, 1, 100000),
  LOGIN_RATE_LIMIT: int(10, 1, 10000),
  LOG_LEVEL: z.enum(["silent", "error", "info"]).default("info"),
  GEOCODER_URL: z
    .string()
    .url()
    .regex(/^https?:\/\//)
    .default("https://nominatim.openstreetmap.org/search"),
  GEOCODER_USER_AGENT: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z
      .string()
      .trim()
      .min(1)
      .refine(
        (value) => !/[\r\n]/.test(value) && userAgentPattern.test(value),
        "must identify the application and include a contact email or HTTPS contact URL",
      )
      .optional(),
  ),
  GEOCODER_TIMEOUT_MS: int(1800, 100, 10000),
  GEOCODER_INTERVAL_MS: int(1100, 1000, 60000),
  GEOCODER_MAX_RETRIES: int(2, 0, 4),
  GEOCODER_RETRY_BASE_MS: int(1200, 100, 10000),
  GEOCODER_RETRY_MAX_MS: int(10000, 10000, 60000),
  GEOCODER_CACHE_TTL_SECONDS: int(86400, 1, 604800),
  GEOCODER_CACHE_SIZE: int(500, 1, 10000),
});

export type Settings = z.infer<typeof schema>;
export const SETTINGS = Symbol("SETTINGS");

export function readSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  if (env === process.env && existsSync(".env")) loadEnvFile(".env");
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(
      "Invalid configuration: " +
        result.error.issues.map((issue) => issue.path.join(".")).join(", "),
    );
  }
  const settings = result.data;
  if (settings.NODE_ENV === "production" && !settings.CORS_ORIGINS.length) {
    throw new Error("Invalid configuration: CORS_ORIGINS");
  }
  if (settings.NODE_ENV !== "production" && !settings.CORS_ORIGINS.length) {
    settings.CORS_ORIGINS = [`http://localhost:${settings.PORT}`];
  }
  return settings;
}
