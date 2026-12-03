import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import { medicationUse } from "@/lib/med-uses";
import { publicName } from "@/lib/people";
import { parsePrice } from "@/lib/price";
import { safeNext } from "@/lib/redirect";

describe("publicName", () => {
  it.each([
    ["Mariela González", "Mariela G."],
    ["mariela  de  la  ossa", "Mariela O."],
    ["Rubén", "Rubén"],
    ["Ana María Ábrego", "Ana Á."],
    ["Mariela G.", "Mariela G."],
    ["", "Paciente"],
    [null, "Paciente"],
    ["alguien@gmail.com", "Paciente"],
  ])("%s → %s", (input, expected) => {
    expect(publicName(input)).toBe(expected);
  });
});

describe("parsePrice", () => {
  it.each([
    ["15.20", 1520],
    ["15,2", 1520],
    ["B/. 15", 1500],
    ["$7.5", 750],
    ["", null],
    ["  ", null],
  ])("%s → %s", (input, expected) => {
    expect(parsePrice(input)).toBe(expected);
  });

  it.each(["abc", "15.234", "0.05", "10000", "-3"])("%s no es válido", (input) => {
    expect(parsePrice(input)).toBeNaN();
  });
});

describe("safeNext", () => {
  it.each([
    ["/reportar?med=x", "/reportar?med=x"],
    ["https://malo.com", "/"],
    ["//malo.com", "/"],
    ["/\\malo.com", "/"],
    ["/entrar", "/"],
    ["/api/auth/signout", "/"],
    [undefined, "/"],
  ])("%s → %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});

describe("medicationUse", () => {
  it("todos los principios activos del catálogo tienen su texto", () => {
    const rows = parse(
      readFileSync(join(process.cwd(), "prisma", "seed", "data", "medications.csv"), "utf8"),
      { columns: true, skip_empty_lines: true, trim: true },
    ) as { active_ingredient: string }[];
    const missing = [...new Set(rows.map((r) => r.active_ingredient))].filter(
      (a) => !medicationUse(a),
    );
    expect(missing).toEqual([]);
  });
});
