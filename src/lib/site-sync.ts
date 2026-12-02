/**
 * Reglas puras de la sincronización con las tiendas en línea de las cadenas (hoy: Super Xtra).
 * Sin dependencias de Next ni de la DB: las usa el worker y tienen tests.
 */
import { distanceKm } from "./geo-math";
import type { Status } from "./status";

type Point = { lat: number; lng: number };

/** Una tienda de la cadena y una sucursal nuestra a menos de `maxMeters` (por defecto 400 m). */
export type StoreMatch<S, B> = { store: S; branch: B; meters: number };

/**
 * Empareja tiendas de la cadena con nuestras sucursales por cercanía, uno a uno: primero los pares
 * más cercanos. Una tienda sin sucursal nuestra cerca (o al revés) queda afuera.
 */
export function matchStores<S extends Point, B extends Point>(
  stores: S[],
  branches: B[],
  maxMeters = 400,
): StoreMatch<S, B>[] {
  const candidates: StoreMatch<S, B>[] = [];
  for (const store of stores) {
    for (const branch of branches) {
      const meters = distanceKm(store, branch) * 1000;
      if (meters <= maxMeters) candidates.push({ store, branch, meters: Math.round(meters) });
    }
  }
  candidates.sort((a, b) => a.meters - b.meters);
  const usedStores = new Set<S>();
  const usedBranches = new Set<B>();
  const matches: StoreMatch<S, B>[] = [];
  for (const c of candidates) {
    if (usedStores.has(c.store) || usedBranches.has(c.branch)) continue;
    usedStores.add(c.store);
    usedBranches.add(c.branch);
    matches.push(c);
  }
  return matches;
}

/**
 * Estado de un medicamento en una tienda a partir de sus productos: "hay" si hay existencia de
 * cualquiera; "no hay" si la tienda respondió por alguno y ninguno tiene; null si no respondió por
 * ninguno (no se sabe: no se reporta nada).
 */
export function statusFromProducts(
  skus: string[],
  stock: Map<string, boolean>,
): Extract<Status, "AVAILABLE" | "OUT"> | null {
  const known = skus.filter((s) => stock.has(s));
  if (!known.length) return null;
  return known.some((s) => stock.get(s)) ? "AVAILABLE" : "OUT";
}

/**
 * Una tienda que no tiene existencia de NINGUNO de los productos consultados (decenas de
 * medicamentos comunes) casi seguro tiene pausada su venta en línea: mejor no decir nada que
 * publicar "no hay" en todo. `stock` solo trae los productos que la tienda vende en línea.
 */
export function storeLooksOffline(stock: Map<string, boolean>): boolean {
  return stock.size === 0 || ![...stock.values()].some(Boolean);
}

/** Cada cuánto se refresca un estado que no cambió, para que no se vea viejo (horas). */
export const SITE_REFRESH_HOURS = 20;

/**
 * Si hay que escribir un reporte nuevo: cuando no había uno de la tienda en línea, cuando el estado
 * cambió o cuando el último ya tiene más de SITE_REFRESH_HOURS (así el historial no se llena de
 * repeticiones y el dato tampoco se ve viejo).
 */
export function needsSiteReport(
  previous: { status: Status; createdAt: Date } | null,
  next: Status,
  now: Date,
): boolean {
  if (!previous) return true;
  if (previous.status !== next) return true;
  return now.getTime() - previous.createdAt.getTime() >= SITE_REFRESH_HOURS * 3_600_000;
}
