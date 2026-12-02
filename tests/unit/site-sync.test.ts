import { describe, expect, it } from "vitest";
import {
  matchStores,
  needsSiteReport,
  statusFromProducts,
  storeLooksOffline,
} from "@/lib/site-sync";

describe("matchStores", () => {
  const branches = [
    { id: 1, lat: 8.988, lng: -79.5228 }, // Vía España
    { id: 2, lat: 9.002, lng: -79.5167 }, // San Fernando
    { id: 3, lat: 9.1, lng: -79.4 }, // lejos de todo
  ];
  it("empareja por cercanía, uno a uno, y deja afuera lo lejano", () => {
    const stores = [
      { seller: "t402", lat: 8.98802, lng: -79.52278 }, // ~10 m de la 1
      { seller: "t400", lat: 9.00203, lng: -79.51672 }, // ~5 m de la 2
      { seller: "t999", lat: 8.5, lng: -80.0 }, // lejos
    ];
    const m = matchStores(stores, branches);
    const pairs = m.map((x) => `${x.store.seller}→${x.branch.id}`).sort();
    expect(pairs).toEqual(["t400→2", "t402→1"]);
  });
  it("si dos tiendas caen cerca de la misma sucursal, gana la más cercana", () => {
    const stores = [
      { seller: "lejos", lat: 8.9905, lng: -79.5228 }, // ~280 m
      { seller: "cerca", lat: 8.9881, lng: -79.5228 }, // ~11 m
    ];
    const m = matchStores(stores, branches.slice(0, 1));
    expect(m).toHaveLength(1);
    expect(m[0]!.store.seller).toBe("cerca");
  });
});

describe("statusFromProducts", () => {
  const stock = new Map([
    ["a", false],
    ["b", true],
    ["c", false],
  ]);
  it("hay si cualquiera de sus productos tiene existencia", () => {
    expect(statusFromProducts(["a", "b"], stock)).toBe("AVAILABLE");
  });
  it("no hay si respondió por alguno y ninguno tiene", () => {
    expect(statusFromProducts(["a", "c", "z"], stock)).toBe("OUT");
  });
  it("sin respuesta por ninguno: no se sabe", () => {
    expect(statusFromProducts(["z"], stock)).toBeNull();
  });
});

describe("needsSiteReport", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  it("sin reporte previo, o si cambió el estado: sí", () => {
    expect(needsSiteReport(null, "OUT", now)).toBe(true);
    expect(needsSiteReport({ status: "OUT", createdAt: hoursAgo(1) }, "AVAILABLE", now)).toBe(true);
  });
  it("mismo estado reciente: no (no se repite en el historial)", () => {
    expect(needsSiteReport({ status: "OUT", createdAt: hoursAgo(8) }, "OUT", now)).toBe(false);
  });
  it("mismo estado pero viejo: se refresca", () => {
    expect(needsSiteReport({ status: "OUT", createdAt: hoursAgo(21) }, "OUT", now)).toBe(true);
  });
});

describe("storeLooksOffline", () => {
  it("una tienda sin existencia de ningún producto (o sin venta en línea) no se reporta", () => {
    expect(storeLooksOffline(new Map())).toBe(true);
    expect(
      storeLooksOffline(
        new Map([
          ["a", false],
          ["b", false],
        ]),
      ),
    ).toBe(true);
  });
  it("con al menos un producto con existencia, sí se reporta", () => {
    expect(
      storeLooksOffline(
        new Map([
          ["a", false],
          ["b", true],
        ]),
      ),
    ).toBe(false);
  });
});
