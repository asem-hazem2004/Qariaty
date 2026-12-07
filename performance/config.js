const env = __ENV;

const isPrivateIpv4 = (hostname) => {
  const octets = hostname.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return false;
  }
  return (
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168) ||
    (octets[0] === 127 && octets[1] === 0 && octets[2] === 0 && octets[3] === 1)
  );
};

const isPrivateHost = (hostname) => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host === "::1" ||
    host === "host.docker.internal" ||
    isPrivateIpv4(host) ||
    [".test", ".internal", ".local"].some((suffix) => host.endsWith(suffix))
  );
};

const required = (name) => {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing required benchmark setting: ${name}`);
  return value;
};

const parseUrl = (value) => {
  const match = value.match(
    /^([a-z][a-z0-9+.-]*):\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i,
  );
  if (!match) return undefined;
  return {
    protocol: `${match[1].toLowerCase()}:`,
    authority: match[2],
    pathname: match[3] || "/",
    search: match[4],
    hash: match[5],
    hostname: match[2]
      .slice(match[2].lastIndexOf("@") + 1)
      .replace(/:\d+$/, ""),
  };
};

const apiUrl = parseUrl(required("BENCH_API_URL"));
const databaseUrl = parseUrl(required("BENCH_DATABASE_URL"));
if (!apiUrl || !databaseUrl) {
  throw new Error("Invalid benchmark API or database URL");
}
if (
  !["http:", "https:"].includes(apiUrl.protocol) ||
  apiUrl.authority.includes("@") ||
  apiUrl.search ||
  apiUrl.hash ||
  !apiUrl.pathname.replace(/\/+$/, "").endsWith("/api/v1") ||
  !isPrivateHost(apiUrl.hostname)
) {
  throw new Error(
    "Benchmark API must be a private HTTP(S) /api/v1 target without URL credentials",
  );
}

const databaseName = decodeURIComponent(databaseUrl.pathname).replace(
  /^\/+/,
  "",
);
if (
  !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
  !isPrivateHost(databaseUrl.hostname) ||
  !databaseName.endsWith("_bench") ||
  /prod(?:uction)?/i.test(databaseName)
) {
  throw new Error(
    "Benchmark database must be a private PostgreSQL database ending in _bench",
  );
}

if (required("BENCH_CONFIRM_DISPOSABLE") !== "YES") {
  throw new Error(
    "Set BENCH_CONFIRM_DISPOSABLE=YES to confirm a disposable target",
  );
}

const peakVus = Number(env.BENCH_PEAK_VUS || "10");
const holdSeconds = Number(env.BENCH_HOLD_SECONDS || "60");
if (!Number.isInteger(peakVus) || peakVus < 1 || peakVus > 100) {
  throw new Error("BENCH_PEAK_VUS must be an integer from 1 to 100");
}
if (!Number.isInteger(holdSeconds) || holdSeconds < 10 || holdSeconds > 600) {
  throw new Error("BENCH_HOLD_SECONDS must be an integer from 10 to 600");
}

export const config = {
  apiRoot: `${apiUrl.origin}${apiUrl.pathname.replace(/\/+$/, "")}`,
  villageId: env.BENCH_VILLAGE_ID?.trim(),
  searchTerm: env.BENCH_SEARCH_TERM || "village",
  governorate: env.BENCH_GOVERNORATE || "benchmark",
  userEmail: required("BENCH_USER_EMAIL"),
  userPassword: required("BENCH_USER_PASSWORD"),
};

export const options = {
  stages: [
    { duration: "30s", target: Math.max(1, Math.ceil(peakVus / 2)) },
    { duration: `${holdSeconds}s`, target: peakVus },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    checks: ["rate>0.99"],
    http_req_duration: ["avg<500", "p(95)<1000"],
    http_req_failed: ["rate<0.01"],
  },
};

export function login(http, check) {
  const response = http.post(
    `${config.apiRoot}/auth/login`,
    JSON.stringify({
      email: config.userEmail,
      password: config.userPassword,
    }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { name: "POST /auth/login" },
    },
  );
  const valid = check(response, {
    "benchmark account login succeeds": (res) => res.status === 200,
  });
  const token = valid ? response.json("accessToken") : undefined;
  if (!token) throw new Error("Benchmark account authentication failed");
  return { token };
}
