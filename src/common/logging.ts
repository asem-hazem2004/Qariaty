const redacted = "[REDACTED]";
const sensitiveKeyFragments = [
  "address",
  "apikey",
  "authorization",
  "cookie",
  "dateofbirth",
  "email",
  "hash",
  "password",
  "phone",
  "phonenumber",
  "secret",
  "token",
];

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  return sensitiveKeyFragments.some((fragment) =>
    normalized.includes(fragment),
  );
}

export function redactSensitiveFields(value: unknown): unknown {
  if (typeof value === "string")
    return value.replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]");
  if (value instanceof Error) return { errorType: value.constructor.name };
  if (Array.isArray(value)) return value.map(redactSensitiveFields);
  if (typeof value !== "object" || value === null) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      isSensitiveKey(key) ? redacted : redactSensitiveFields(child),
    ]),
  );
}

export function writeLog(
  level: "error" | "info" | "warn",
  event: Record<string, unknown>,
): void {
  const serialized = JSON.stringify(redactSensitiveFields(event));
  if (level === "error") console.error(serialized);
  else if (level === "warn") console.warn(serialized);
  else console.log(serialized);
}
