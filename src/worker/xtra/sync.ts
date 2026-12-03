/**
 * Sincronización con la tienda en línea de Super Xtra: existencia por sucursal de los medicamentos
 * de XTRA_SKUS → reportes con source SITE ("Tienda en línea de la cadena") → disponibilidad.
 *
 * Una petición por tienda (todos los productos juntos), una por segundo: ~27 peticiones por corrida.
 * Solo escribe cuando el estado cambió o el último dato tiene más de SITE_REFRESH_HOURS.
 * Sin dependencias de Next: corre en el worker (y con `pnpm xtra:sync` a mano).
 */
import { env } from "@/lib/env";
import {
  matchStores,
  needsSiteReport,
  statusFromProducts,
  storeLooksOffline,
} from "@/lib/site-sync";
import type { Status } from "@/lib/status";
import { recomputeAvailability } from "@/server/availability-core";
import { db } from "@/server/db";
import { enqueueAlerts } from "@/server/queue";
import { listStores, stockAtStore } from "./client";
import { XTRA_SKUS } from "./skus";

/** Slug de nuestra cadena en chains.csv. */
const CHAIN_SLUG = "xtra-farma";
const PAUSE_MS = 1000;

export type SyncSummary = {
  stores: number;
  matched: number;
  unmatched: string[];
  checked: number;
  written: number;
  changed: number;
  nowAvailable: number;
  failedStores: string[];
  /** Tiendas sin venta en línea (ningún producto con existencia): no se reporta nada. */
  offlineStores: string[];
};

type Write = { branchId: number; medicationId: number; status: Status; changed: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function syncXtra({ dry = false, log = console.log } = {}): Promise<SyncSummary> {
  const [stores, branches, meds] = await Promise.all([
    listStores(),
    db.branch.findMany({
      where: { chain: { slug: CHAIN_SLUG } },
      select: { id: true, name: true, lat: true, lng: true },
    }),
    db.medication.findMany({
      where: { slug: { in: Object.keys(XTRA_SKUS) } },
      select: { id: true, slug: true },
    }),
  ]);
  const matches = matchStores(stores, branches);
  const matchedSellers = new Set(matches.map((m) => m.store.seller));
  const allSkus = [...new Set(meds.flatMap((m) => XTRA_SKUS[m.slug] ?? []))];
  const summary: SyncSummary = {
    stores: stores.length,
    matched: matches.length,
    unmatched: stores.filter((s) => !matchedSellers.has(s.seller)).map((s) => s.name),
    checked: 0,
    written: 0,
    changed: 0,
    nowAvailable: 0,
    failedStores: [],
    offlineStores: [],
  };
  log(`Xtra: ${stores.length} tiendas, ${matches.length} emparejadas con nuestras sucursales`);

  // 1. Leer existencia (red) y decidir qué escribir, sin tocar la DB todavía.
  const now = new Date();
  const writes: Write[] = [];
  for (const { store, branch, meters } of matches) {
    let stock: Map<string, boolean>;
    try {
      // Solo los productos que la tienda vende en línea; "unknown" no cuenta ni como hay ni como no.
      const items = await stockAtStore(store.seller, allSkus);
      stock = new Map(
        items.filter((s) => s.state !== "unknown").map((s) => [s.sku, s.state === "available"]),
      );
    } catch (error) {
      summary.failedStores.push(store.name);
      log(`  ✗ ${store.name}: ${(error as Error).message}`);
      await sleep(PAUSE_MS);
      continue;
    }
    if (storeLooksOffline(stock)) {
      summary.offlineStores.push(store.name);
      log(`  · ${store.name} → ${branch.name}: sin venta en línea, no se reporta nada`);
      await sleep(PAUSE_MS);
      continue;
    }
    const line: string[] = [];
    for (const med of meds) {
      const status = statusFromProducts(XTRA_SKUS[med.slug] ?? [], stock);
      if (!status) continue;
      summary.checked++;
      const previous = await db.report.findFirst({
        where: { branchId: branch.id, medicationId: med.id, source: "SITE" },
        orderBy: { createdAt: "desc" },
        select: { status: true, createdAt: true },
      });
      // "atorvastatina-20-mg-tabletas" → "atorvastatina-20": distingue las concentraciones.
      line.push(
        `${med.slug.split("-").slice(0, 2).join("-")}:${status === "AVAILABLE" ? "✓" : "✗"}`,
      );
      if (!needsSiteReport(previous, status, now)) continue;
      writes.push({
        branchId: branch.id,
        medicationId: med.id,
        status,
        changed: previous?.status !== status,
      });
    }
    log(`  ${store.name} → ${branch.name} (${meters} m): ${line.join(" ")}`);
    await sleep(PAUSE_MS);
  }
  summary.written = writes.length;
  summary.changed = writes.filter((w) => w.changed).length;
  if (dry || !writes.length) return summary;

  // 2. Escribir: cada par en su transacción (candado por par en recomputeAvailability).
  const alertReportIds: string[] = [];
  const touchedMeds = new Set<number>();
  for (const w of writes) {
    const reportId = await db.$transaction(async (tx) => {
      const r = await tx.report.create({
        data: {
          medicationId: w.medicationId,
          branchId: w.branchId,
          status: w.status,
          source: "SITE",
        },
        select: { id: true },
      });
      const next = await recomputeAvailability(tx, w.branchId, w.medicationId);
      // Avisar solo cuando pasa a "hay" (no cada vez que se refresca un "hay" que ya estaba).
      return w.changed && next?.status === "AVAILABLE" ? r.id : null;
    });
    touchedMeds.add(w.medicationId);
    if (reportId) alertReportIds.push(reportId);
  }
  summary.nowAvailable = alertReportIds.length;

  for (const id of alertReportIds) {
    await enqueueAlerts(id).catch((e) => log(`  enqueueAlerts: ${(e as Error).message}`));
  }
  await refreshPages([...touchedMeds]);
  return summary;
}

/** Pide a la app que refresque resultados y portada de los medicamentos que cambiaron. */
async function refreshPages(medicationIds: number[]) {
  if (!env.INTERNAL_SECRET || !medicationIds.length) return;
  const tags = [...medicationIds.map((id) => `availability:${id}`), "availability:overview"];
  try {
    await fetch(`${env.APP_INTERNAL_URL}/api/internal/revalidate`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-secret": env.INTERNAL_SECRET },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch (error) {
    // Los datos ya están; las páginas se actualizan solas cuando vence su caché.
    console.warn("No se pudo avisar a la app:", error);
  }
}
