import http from "k6/http";
import { check, group, sleep } from "k6";
import { config, login, options } from "../config.js";

if (
  !config.villageId ||
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    config.villageId,
  )
) {
  throw new Error("BENCH_VILLAGE_ID must be a UUID");
}

export { options };

export function setup() {
  return login(http, check);
}

export default function (data) {
  const params = {
    headers: { Authorization: `Bearer ${data.token}` },
  };

  group("village listing and search", () => {
    const listing = http.get(
      `${config.apiRoot}/villages?page=1&limit=20&sort=slug`,
      { ...params, tags: { name: "GET /villages (page)" } },
    );
    check(listing, { "village page returns 200": (res) => res.status === 200 });

    const search = http.get(
      `${config.apiRoot}/villages?q=${encodeURIComponent(config.searchTerm)}&page=1&limit=20&sort=name`,
      { ...params, tags: { name: "GET /villages (search)" } },
    );
    check(search, {
      "village search returns 200": (res) => res.status === 200,
    });
  });

  group("village detail and filters", () => {
    const detail = http.get(`${config.apiRoot}/villages/${config.villageId}`, {
      ...params,
      tags: { name: "GET /villages/:id" },
    });
    check(detail, {
      "village detail returns 200": (res) => res.status === 200,
    });

    const filtered = http.get(
      `${config.apiRoot}/villages?governorate=${encodeURIComponent(config.governorate)}&status=PENDING&page=1&limit=10&sort=newest`,
      { ...params, tags: { name: "GET /villages (filter/sort)" } },
    );
    check(filtered, {
      "filtered village page returns 200": (res) => res.status === 200,
    });
  });

  sleep(1);
}
