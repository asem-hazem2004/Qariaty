import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Role } from "../../src/database/models";

describe("documented role model", () => {
  it("matches the roles implemented by the application", () => {
    const markdown = readFileSync(
      join(process.cwd(), "docs", "security", "review", "03-roles.md"),
      "utf8",
    );
    const section = markdown.match(
      /## Supported roles\r?\n([\s\S]*?)(?=\r?\n## |$)/,
    );
    if (!section) throw new Error("Supported roles section is missing");
    const documentedRoles = [
      ...section[1].matchAll(/^\|\s*([A-Z][A-Z0-9_]*)\s*\|/gm),
    ].map((match) => match[1]);
    const implementedRoles = Object.values(Role);

    expect(documentedRoles).toHaveLength(new Set(documentedRoles).size);
    expect([...documentedRoles].sort()).toEqual([...implementedRoles].sort());
  });
});
