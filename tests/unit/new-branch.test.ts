import { describe, expect, it } from "vitest";
import {
  CHAIN_COLORS,
  branchSlugBase,
  chainColor,
  formatPanamaPhone,
  isShortMapsLink,
  parseBranchEdit,
  parseMapsLink,
  parseNewBranch,
  uniqueSlug,
} from "@/lib/new-branch";

const form = (fields: Record<string, string>) => Object.entries(fields);
const base = {
  chainId: "new",
  chainName: "Farmacia Lourdes",
  name: "Betania",
  address: "Vía Ricardo J. Alfaro, local 4",
  lat: "9.0123",
  lng: "-79.5234",
};

describe("parseMapsLink", () => {
  it("prefiere el lugar (!3d!4d) al centro de la vista (@)", () => {
    expect(
      parseMapsLink(
        "https://www.google.com/maps/place/Farmacia/@8.99,-79.52,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d8.9812345!4d-79.5201234",
      ),
    ).toEqual({ lat: 8.981235, lng: -79.520123 });
  });

  it("lee ?q=, ?query= y @lat,lng", () => {
    expect(parseMapsLink("https://maps.google.com/?q=8.98,-79.52")).toEqual({
      lat: 8.98,
      lng: -79.52,
    });
    expect(parseMapsLink("https://www.google.com/maps/search/?api=1&query=9.01%2C-79.5")).toEqual({
      lat: 9.01,
      lng: -79.5,
    });
    expect(parseMapsLink("https://www.google.com/maps/@9.0012,-79.5111,18z")).toEqual({
      lat: 9.0012,
      lng: -79.5111,
    });
  });

  it("acepta coordenadas pegadas y rechaza lo de fuera de Panamá", () => {
    expect(parseMapsLink(" 8.98123, -79.52123 ")).toEqual({ lat: 8.98123, lng: -79.52123 });
    expect(parseMapsLink("40.4168, -3.7038")).toBeNull();
    expect(parseMapsLink("Farmacia Lourdes")).toBeNull();
  });

  it("reconoce los enlaces cortos de compartir", () => {
    expect(isShortMapsLink("https://maps.app.goo.gl/AbC123")).toBe(true);
    expect(isShortMapsLink("http://maps.app.goo.gl/AbC123")).toBe(false);
    expect(isShortMapsLink("https://evil.example/maps.app.goo.gl")).toBe(false);
  });
});

describe("formatPanamaPhone", () => {
  it("da formato a fijos y celulares, con o sin 507", () => {
    expect(formatPanamaPhone("2234567")).toBe("+507 223-4567");
    expect(formatPanamaPhone("+507 6639 4993")).toBe("+507 6639-4993");
    expect(formatPanamaPhone("507-223-4567")).toBe("+507 223-4567");
    expect(formatPanamaPhone("12345")).toBeNull();
  });
});

describe("slugs y color", () => {
  it("no repite slugs", () => {
    expect(uniqueSlug("farmacia-lourdes", [])).toBe("farmacia-lourdes");
    expect(uniqueSlug("farmacia-lourdes", ["farmacia-lourdes", "farmacia-lourdes-2"])).toBe(
      "farmacia-lourdes-3",
    );
    expect(branchSlugBase("farmacia-lourdes", "Betania Centro")).toBe(
      "farmacia-lourdes-betania-centro",
    );
  });

  it("el color sale de la paleta y es estable", () => {
    expect(CHAIN_COLORS).toContain(chainColor("farmacia-lourdes"));
    expect(chainColor("farmacia-lourdes")).toBe(chainColor("farmacia-lourdes"));
  });
});

describe("parseNewBranch", () => {
  it("lee una farmacia independiente con WhatsApp y encuesta", () => {
    const r = parseNewBranch(
      form({
        ...base,
        phone: "223-4567",
        whatsapp: "6639-4993",
        hours: "Lun–Sáb 8:00–20:00",
        optIn: "on",
        intent: "send",
      }),
    );
    expect(r).toEqual({
      ok: true,
      data: {
        chainId: null,
        chainName: "Farmacia Lourdes",
        name: "Betania",
        address: "Vía Ricardo J. Alfaro, local 4",
        phone: "+507 223-4567",
        whatsapp: "50766394993",
        hours: "Lun–Sáb 8:00–20:00",
        lat: 9.0123,
        lng: -79.5234,
        optIn: true,
        sendNow: true,
        confirmedNearby: false,
      },
    });
  });

  it("con una cadena existente no pide el nombre de la farmacia", () => {
    const r = parseNewBranch(form({ ...base, chainId: "4", chainName: "" }));
    expect(r.ok && r.data.chainId).toBe(4);
    expect(r.ok && r.data.chainName).toBeNull();
  });

  it("explica qué falta", () => {
    const err = (fields: Record<string, string>) => {
      const r = parseNewBranch(form({ ...base, ...fields }));
      return r.ok ? null : r.error;
    };
    expect(err({ chainName: "" })).toMatch(/nombre de la farmacia/);
    expect(err({ lat: "" })).toMatch(/ubicación/);
    expect(err({ lat: "40.1" })).toMatch(/ubicación/);
    expect(err({ phone: "123" })).toMatch(/teléfono/);
    expect(err({ whatsapp: "223-4567" })).toMatch(/celular/);
    expect(err({ optIn: "on" })).toMatch(/falta el WhatsApp/);
    expect(err({ whatsapp: "6639-4993", intent: "send" })).toMatch(/marca que aceptó/);
  });
});

describe("parseBranchEdit", () => {
  const edit = {
    branchId: "12",
    chainId: "4",
    name: "Betania",
    address: "Vía Ricardo J. Alfaro, local 4",
  };

  it("lee los datos y deja vacíos teléfono y horario", () => {
    expect(parseBranchEdit(form({ ...edit, phone: "", hours: " " }))).toEqual({
      ok: true,
      data: {
        branchId: 12,
        chainId: 4,
        chainName: null,
        name: "Betania",
        address: "Vía Ricardo J. Alfaro, local 4",
        phone: null,
        hours: null,
      },
    });
  });

  it("toma el nombre de la farmacia solo si viene en el formulario", () => {
    const r = parseBranchEdit(
      form({ ...edit, chainName: " Farmacia  Lourdes ", phone: "2234567" }),
    );
    expect(r.ok && r.data.chainName).toBe("Farmacia Lourdes");
    expect(r.ok && r.data.phone).toBe("+507 223-4567");
  });

  it("explica qué falta", () => {
    const err = (fields: Record<string, string>) => {
      const r = parseBranchEdit(form({ ...edit, ...fields }));
      return r.ok ? null : r.error;
    };
    expect(err({ branchId: "x" })).toMatch(/sucursal/);
    expect(err({ chainId: "" })).toMatch(/cadena/);
    expect(err({ chainName: "" })).toMatch(/nombre de la farmacia/);
    expect(err({ address: "" })).toMatch(/dirección/);
    expect(err({ phone: "99" })).toMatch(/teléfono/);
  });
});
