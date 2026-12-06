/**
 * Reglas puras para «Agregar farmacia» (/admin/farmacias/nueva): leer el formulario, sacar el
 * punto de un enlace de Google Maps, dar formato al teléfono y armar slugs sin repetir.
 * Sin dependencias de Next ni de la DB.
 */
import { slugify } from "./branch-import";
import { branchPoint } from "./geo";
import { panamaWhatsapp } from "./whatsapp";

type Point = { lat: number; lng: number };

/** Distancia (m) a la que otra sucursal cuenta como «posible duplicado». */
export const NEARBY_M = 100;

/** Colores de distintivo que puede tener una cadena (los de `chains.csv`). */
export const CHAIN_COLORS = ["teal", "yellow", "salmon", "pink", "blue", "sun", "lime"] as const;
export type ChainColor = (typeof CHAIN_COLORS)[number];

/** Color fijo para una cadena nueva, elegido por su slug (siempre el mismo para el mismo nombre). */
export function chainColor(slug: string): ChainColor {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CHAIN_COLORS[h % CHAIN_COLORS.length]!;
}

/** `base`, o `base-2`, `base-3`… el primero que no esté en `taken`. */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const clean = base.slice(0, 74).replace(/-+$/, "") || "farmacia";
  if (!used.has(clean)) return clean;
  for (let n = 2; ; n++) {
    const candidate = `${clean}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** Slug de la sucursal: cadena + barrio ("farmacia-lourdes-betania"). */
export const branchSlugBase = (chainSlug: string, name: string) => slugify(`${chainSlug} ${name}`);

/**
 * Teléfono de Panamá con el formato de la ficha: fijo «+507 223-4567», celular «+507 6639-4993».
 * Acepta con o sin 507, espacios o guiones. Otro formato → null.
 */
export function formatPanamaPhone(input: string | null | undefined): string | null {
  const digits = (input ?? "").replace(/\D/g, "");
  const local = digits.length > 8 && digits.startsWith("507") ? digits.slice(3) : digits;
  if (/^[2-9]\d{6}$/.test(local)) return `+507 ${local.slice(0, 3)}-${local.slice(3)}`;
  if (/^6\d{7}$/.test(local)) return `+507 ${local.slice(0, 4)}-${local.slice(4)}`;
  return null;
}

/** Enlace corto de compartir de Google Maps (hay que seguir la redirección para ver el punto). */
export function isShortMapsLink(text: string): boolean {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && ["maps.app.goo.gl", "goo.gl"].includes(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Punto de un enlace largo de Google Maps o de coordenadas pegadas («8.98123, -79.52123»).
 * En un enlace de un lugar manda `!3d…!4d…` (el lugar); si no, `?q=`/`query=`/`ll=`, y al final
 * `@lat,lng` (el centro de la vista). Fuera de Panamá o sin punto → null.
 */
export function parseMapsLink(text: string): Point | null {
  const t = text.trim();
  const num = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const pair = new RegExp(String.raw`^${num}\s*[,\s]\s*${num}$`);

  const plain = t.match(pair);
  if (plain) return branchPoint(plain[1], plain[2]);

  const place = t.match(new RegExp(String.raw`!3d${num}!4d${num}`));
  if (place) return branchPoint(place[1], place[2]);

  try {
    const url = new URL(t);
    for (const key of ["q", "query", "ll", "destination"]) {
      const m = url.searchParams.get(key)?.trim().match(pair);
      if (m) return branchPoint(m[1], m[2]);
    }
  } catch {
    // No es una URL: puede ser un texto con @lat,lng.
  }

  const at = t.match(new RegExp(String.raw`@${num},${num}`));
  return at ? branchPoint(at[1], at[2]) : null;
}

export type NewBranch = {
  /** Cadena existente, o null para crear una nueva con `chainName`. */
  chainId: number | null;
  chainName: string | null;
  name: string;
  address: string;
  phone: string | null;
  whatsapp: string | null;
  hours: string | null;
  lat: number;
  lng: number;
  optIn: boolean;
  /** Mandar la encuesta de WhatsApp apenas se guarde. */
  sendNow: boolean;
  /** Ya vio el aviso de que hay otra sucursal a menos de 100 m y sigue. */
  confirmedNearby: boolean;
};

const text = (v: FormDataEntryValue | undefined, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Lee el formulario de «Agregar farmacia». Los errores salen listos para mostrar. */
export function parseNewBranch(
  entries: Iterable<[string, FormDataEntryValue]>,
): { ok: true; data: NewBranch } | { ok: false; error: string } {
  const f = Object.fromEntries(entries);

  const chainRaw = text(f.chainId, 12);
  const chainId = chainRaw === "new" || chainRaw === "" ? null : Number(chainRaw);
  if (chainId !== null && (!Number.isInteger(chainId) || chainId <= 0)) {
    return { ok: false, error: "Elige una cadena." };
  }
  const chainName = chainId === null ? text(f.chainName, 60) : null;
  if (chainId === null && (chainName ?? "").length < 3) {
    return { ok: false, error: "Escribe el nombre de la farmacia." };
  }

  const name = text(f.name, 80);
  if (name.length < 2) return { ok: false, error: "Escribe el barrio o el nombre de la sucursal." };

  const point = branchPoint(f.lat, f.lng);
  if (!point)
    return { ok: false, error: "Falta la ubicación: usa el GPS o pega el enlace de Maps." };

  const address = text(f.address, 200);
  if (address.length < 3) return { ok: false, error: "Escribe la dirección." };

  const phoneRaw = text(f.phone, 30);
  const phone = phoneRaw ? formatPanamaPhone(phoneRaw) : null;
  if (phoneRaw && !phone) {
    return { ok: false, error: "El teléfono debe ser de Panamá (223-4567 o 6xxx-xxxx)." };
  }

  const waRaw = text(f.whatsapp, 30);
  const whatsapp = waRaw ? panamaWhatsapp(waRaw) : null;
  if (waRaw && !whatsapp) {
    return { ok: false, error: "El WhatsApp debe ser un celular de Panamá (6xxx-xxxx)." };
  }

  const optIn = f.optIn === "on";
  if (optIn && !whatsapp) {
    return { ok: false, error: "Para el mensaje semanal falta el WhatsApp." };
  }
  const sendNow = f.intent === "send";
  if (sendNow && !optIn) {
    return { ok: false, error: "Para mandar la encuesta, marca que aceptó el WhatsApp semanal." };
  }

  return {
    ok: true,
    data: {
      chainId,
      chainName,
      name,
      address,
      phone,
      whatsapp,
      hours: text(f.hours, 120) || null,
      ...point,
      optIn,
      sendNow,
      confirmedNearby: f.confirmNearby === "1",
    },
  };
}

export type BranchEdit = {
  branchId: number;
  chainId: number;
  /** Nombre nuevo de la cadena; solo se usa si la cadena es de esta sucursal sola. */
  chainName: string | null;
  name: string;
  address: string;
  phone: string | null;
  hours: string | null;
};

/** Lee el formulario de «Editar datos» de una sucursal (ubicación y WhatsApp van aparte). */
export function parseBranchEdit(
  entries: Iterable<[string, FormDataEntryValue]>,
): { ok: true; data: BranchEdit } | { ok: false; error: string } {
  const f = Object.fromEntries(entries);

  const branchId = Number(f.branchId);
  if (!Number.isInteger(branchId) || branchId <= 0) {
    return { ok: false, error: "Falta la sucursal." };
  }
  const chainId = Number(f.chainId);
  if (!Number.isInteger(chainId) || chainId <= 0) return { ok: false, error: "Elige una cadena." };

  const chainName = "chainName" in f ? text(f.chainName, 60) : null;
  if (chainName !== null && chainName.length < 3) {
    return { ok: false, error: "Escribe el nombre de la farmacia." };
  }

  const name = text(f.name, 80);
  if (name.length < 2) return { ok: false, error: "Escribe el barrio o el nombre de la sucursal." };

  const address = text(f.address, 200);
  if (address.length < 3) return { ok: false, error: "Escribe la dirección." };

  const phoneRaw = text(f.phone, 30);
  const phone = phoneRaw ? formatPanamaPhone(phoneRaw) : null;
  if (phoneRaw && !phone) {
    return { ok: false, error: "El teléfono debe ser de Panamá (223-4567 o 6xxx-xxxx)." };
  }

  return {
    ok: true,
    data: {
      branchId,
      chainId,
      chainName,
      name,
      address,
      phone,
      hours: text(f.hours, 120) || null,
    },
  };
}
