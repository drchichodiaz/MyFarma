/**
 * Estado actual de (sucursal, medicamento) a partir del historial: lo usan la web (reportes,
 * confirmaciones, carga rápida) y el worker (sincronización con las tiendas en línea).
 * Sin dependencias de Next: la imagen del worker no lo trae.
 */
import type { Prisma } from "@/generated/prisma/client";
import { computeAvailability, type AvailabilityEvent } from "@/lib/availability-rules";

/** Solo cuentan los últimos 90 días para el estado actual. */
const HISTORY_DAYS = 90;

export type Tx = Prisma.TransactionClient;

/**
 * Recalcula el estado actual de (sucursal, medicamento) desde su historial reciente.
 * Va dentro de la misma transacción que el reporte o la confirmación.
 */
export async function recomputeAvailability(tx: Tx, branchId: number, medicationId: number) {
  // Dos reportes a la vez sobre el mismo par: el segundo espera y ve al primero.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${branchId}::int, ${medicationId}::int)`;
  const since = new Date(Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000);
  const reports = await tx.report.findMany({
    where: { branchId, medicationId, hidden: false, createdAt: { gte: since } },
    select: {
      id: true,
      userId: true,
      status: true,
      priceCents: true,
      createdAt: true,
      confirmations: { select: { userId: true, agrees: true, createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const events: AvailabilityEvent[] = reports.flatMap((r) => [
    {
      kind: "report" as const,
      id: r.id,
      userId: r.userId,
      status: r.status,
      priceCents: r.priceCents,
      at: r.createdAt,
    },
    ...r.confirmations.map((c) => ({
      kind: "confirmation" as const,
      reportStatus: r.status,
      userId: c.userId,
      agrees: c.agrees,
      at: c.createdAt,
    })),
  ]);

  const next = computeAvailability(events);
  const key = { branchId_medicationId: { branchId, medicationId } };
  if (!next) {
    await tx.availability.deleteMany({ where: { branchId, medicationId } });
    return null;
  }
  await tx.availability.upsert({
    where: key,
    create: { branchId, medicationId, ...next },
    update: next,
  });
  return next;
}
