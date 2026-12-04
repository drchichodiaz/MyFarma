/**
 * Worker de MyFarma (contenedor aparte, mismo código que la app): alertas, fotos y la
 * sincronización con la tienda en línea de Super Xtra (si XTRA_SYNC=1).
 *
 *   pnpm worker   →   tsx --conditions=react-server src/worker/index.ts
 *
 * --conditions=react-server: permite importar los módulos "server-only" de src/server.
 */
// Primero Sentry, para que vea los errores de todo lo que se carga después.
import { flushSentry, reportJobFailure } from "./sentry";
import { Queue, Worker } from "bullmq";
import { env } from "@/lib/env";
import { db } from "@/server/db";
import {
  ALERT_QUEUE,
  enqueuePhoto,
  PHOTO_QUEUE,
  queueConnection,
  WHATSAPP_QUEUE,
  type AlertJob,
  type PhotoJob,
  type WhatsappJob,
} from "@/server/queue";
import { whatsappEnabled } from "@/server/whatsapp-api";
import { photosEnabled } from "@/server/storage";
import { dispatchAlerts } from "./dispatch-alerts";
import { failPhoto, processPhoto } from "./process-photo";
import { handleIncoming, sendInvites } from "./whatsapp";
import { syncXtra } from "./xtra/sync";

const workers: Worker[] = [];

// ── Alertas (siempre) ──
const alerts = new Worker<AlertJob>(ALERT_QUEUE, async (job) => dispatchAlerts(job.data.reportId), {
  connection: queueConnection(),
  concurrency: 2,
});
alerts.on("completed", (job, result) => console.log(`✓ alertas ${job.data.reportId}: ${result}`));
alerts.on("failed", (job, error) => {
  console.error(`✗ alertas ${job?.data.reportId} (intento ${job?.attemptsMade}):`, error.message);
  if (!job || job.attemptsMade >= (job.opts.attempts ?? 1)) {
    reportJobFailure(ALERT_QUEUE, job?.data.reportId, error);
  }
});
workers.push(alerts);

// ── Tienda en línea de Super Xtra: existencia por sucursal, a las 07:00 y 15:00 de Panamá ──
const SYNC_QUEUE = "sync";
const syncQueue = new Queue(SYNC_QUEUE, { connection: queueConnection() });
if (env.XTRA_SYNC === "1") {
  void syncQueue
    .upsertJobScheduler(
      "xtra",
      { pattern: "0 7,15 * * *", tz: "America/Panama" },
      { name: "xtra", opts: { removeOnComplete: 50, removeOnFail: 50 } },
    )
    .catch((e) => console.error("No se pudo programar la sincronización con Xtra:", e));
  // Y una vez al arrancar (p. ej. después de un deploy), como mucho una por hora: no repite
  // reportes que no cambiaron, así que cuesta ~27 consultas a Xtra.
  const hour = new Date().toISOString().slice(0, 13);
  void syncQueue
    .add("xtra", {}, { jobId: `xtra-start-${hour}`, removeOnComplete: 50, removeOnFail: 50 })
    .catch(() => {});
  const sync = new Worker(
    SYNC_QUEUE,
    async () => {
      const s = await syncXtra({ log: (m) => console.log(m) });
      return `${s.matched} sucursales, ${s.written} reportes (${s.changed} cambios, ${s.nowAvailable} a "hay"), sin venta en línea: ${s.offlineStores.length}, fallaron: ${s.failedStores.length}`;
    },
    { connection: queueConnection(), concurrency: 1 },
  );
  sync.on("completed", (_job, result) => console.log(`✓ sync Xtra: ${result}`));
  sync.on("failed", (_job, error) => {
    console.error("✗ sync Xtra:", error.message);
    reportJobFailure(SYNC_QUEUE, undefined, error);
  });
  workers.push(sync);
} else {
  // Apagada: que no quede una programación vieja en Redis.
  void syncQueue.removeJobScheduler("xtra").catch(() => {});
}

// ── Bot de WhatsApp para farmacias (solo si hay token y número) ──
const whatsappQueue = new Queue<WhatsappJob>(WHATSAPP_QUEUE, { connection: queueConnection() });
if (whatsappEnabled) {
  const wa = new Worker<WhatsappJob>(
    WHATSAPP_QUEUE,
    async (job) => {
      const data = job.data;
      if (data.type === "incoming") return handleIncoming(data.message);
      if (data.type === "invite") return sendInvites(data.branchId);
      return sendInvites();
    },
    // De a uno: las respuestas de una misma farmacia llegan en orden.
    { connection: queueConnection(), concurrency: 1 },
  );
  wa.on("completed", (job, result) => console.log(`✓ whatsapp ${job.name}: ${result}`));
  wa.on("failed", (job, error) => {
    console.error(`✗ whatsapp ${job?.name} (intento ${job?.attemptsMade}):`, error.message);
    if (!job || job.attemptsMade >= (job.opts.attempts ?? 1)) {
      reportJobFailure(WHATSAPP_QUEUE, job?.id, error);
    }
  });
  workers.push(wa);
}
// Ronda semanal: lunes 9:00 de Panamá, solo con WHATSAPP_WEEKLY=1.
if (whatsappEnabled && env.WHATSAPP_WEEKLY === "1") {
  void whatsappQueue
    .upsertJobScheduler(
      "weekly",
      { pattern: "0 9 * * 1", tz: "America/Panama" },
      {
        name: "weekly",
        data: { type: "weekly" },
        opts: { removeOnComplete: 50, removeOnFail: 50 },
      },
    )
    .catch((e) => console.error("No se pudo programar el WhatsApp semanal:", e));
} else {
  void whatsappQueue.removeJobScheduler("weekly").catch(() => {});
}

// ── Fotos (solo si R2 está configurado) ──
if (photosEnabled) {
  const photos = new Worker<PhotoJob>(PHOTO_QUEUE, async (job) => processPhoto(job.data.reportId), {
    connection: queueConnection(),
    concurrency: 1,
  });
  photos.on("completed", (job, result) => console.log(`✓ foto ${job.data.reportId}: ${result}`));
  photos.on("failed", async (job, error) => {
    if (!job) return;
    console.error(`✗ foto ${job.data.reportId} (intento ${job.attemptsMade}):`, error.message);
    if (job.attemptsMade >= (job.opts.attempts ?? 1)) {
      reportJobFailure(PHOTO_QUEUE, job.data.reportId, error);
      await failPhoto(job.data.reportId);
    }
  });
  workers.push(photos);
} else {
  console.warn("Sin R2_PHOTOS_*: el worker no procesa fotos (solo alertas).");
}

/**
 * Barrido: Redis no guarda la cola en disco, así que tras un reinicio se re-encolan
 * las fotos que quedaron en PENDING. El jobId evita duplicados.
 */
async function sweep() {
  if (!photosEnabled) return;
  const stuck = await db.report.findMany({
    where: { photoStatus: "PENDING", createdAt: { lt: new Date(Date.now() - 2 * 60_000) } },
    select: { id: true },
    take: 100,
  });
  for (const r of stuck) await enqueuePhoto(r.id);
  if (stuck.length) console.log(`↻ re-encoladas ${stuck.length} fotos pendientes`);
}
void sweep();
const timer = setInterval(() => void sweep().catch(console.error), 5 * 60_000);

// Un error que nadie atrapó: a Sentry (que ya lo captura) y al log; el contenedor se reinicia solo.
process.on("unhandledRejection", (reason) => console.error("unhandledRejection:", reason));

async function shutdown() {
  clearInterval(timer);
  await Promise.all(workers.map((w) => w.close()));
  await syncQueue.close();
  await whatsappQueue.close();
  await db.$disconnect();
  await flushSentry();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

console.log(
  `▶ worker listo (${photosEnabled ? "alertas + fotos" : "alertas"}${env.XTRA_SYNC === "1" ? " + sync Xtra" : ""}${whatsappEnabled ? " + WhatsApp" : ""})`,
);
