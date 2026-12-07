import http from "k6/http";
import { check, group, sleep } from "k6";
import exec from "k6/execution";
import { config, login, options } from "../config.js";

http.setResponseCallback(http.expectedStatuses(200, 201, 204, 400, 401));

export { options };

export function setup() {
  return login(http, check);
}

export default function (data) {
  const auth = {
    headers: {
      Authorization: `Bearer ${data.token}`,
      "Content-Type": "application/json",
    },
  };
  const unauth = { headers: { "Content-Type": "application/json" } };
  const suffix = `${Date.now()}-${exec.vu.idInTest}-${exec.scenario.iterationInTest}`;
  let village;
  let version;

  group("authentication and validation", () => {
    const denied = http.post(`${config.apiRoot}/villages`, JSON.stringify({}), {
      ...unauth,
      tags: { name: "POST /villages (unauthenticated)" },
    });
    check(denied, {
      "unauthenticated creation returns 401": (res) => res.status === 401,
    });

    const invalid = http.post(
      `${config.apiRoot}/villages`,
      JSON.stringify({}),
      { ...auth, tags: { name: "POST /villages (invalid)" } },
    );
    check(invalid, {
      "invalid creation returns 400": (res) => res.status === 400,
    });
  });

  group("isolated authenticated village write", () => {
    const created = http.post(
      `${config.apiRoot}/villages`,
      JSON.stringify({
        slug: `bench-${suffix}`,
        nameAr: `اختبار ${suffix}`,
        nameEn: `Benchmark ${suffix}`,
        governorate: config.governorate,
        reason: "Creating isolated benchmark data",
      }),
      { ...auth, tags: { name: "POST /villages (authorized)" } },
    );
    const createdOk = check(created, {
      "authorized village creation returns 201": (res) => res.status === 201,
    });
    if (!createdOk) return;

    village = created.json();
    version = village.version;
    try {
      const updated = http.patch(
        `${config.apiRoot}/villages/${village.id}`,
        JSON.stringify({
          version,
          nameEn: `Benchmark updated ${suffix}`,
          reason: "Updating isolated benchmark data",
        }),
        { ...auth, tags: { name: "PATCH /villages/:id (authorized)" } },
      );
      check(updated, {
        "authorized village update returns 200": (res) => res.status === 200,
      });
      if (updated.status === 200) {
        const result = updated.json();
        if (Number.isInteger(result.version)) version = result.version;
      }
    } finally {
      const archived = http.del(
        `${config.apiRoot}/villages/${village.id}?version=${version}&reason=Disposable%20benchmark%20cleanup`,
        null,
        { ...auth, tags: { name: "DELETE /villages/:id (cleanup)" } },
      );
      check(archived, {
        "benchmark village is archived": (res) => res.status === 204,
      });
    }
  });

  sleep(1);
}
