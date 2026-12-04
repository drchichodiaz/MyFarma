/**
 * Bot de WhatsApp para farmacias (lado del worker): atiende lo que llega por el webhook,
 * guarda cada respuesta como reporte (`source = PHARMACY`) y manda la invitación semanal.
 *
 * Para que Meta no bloquee el número:
 * - solo se escribe a sucursales que aceptaron (`whatsapp_opt_in_at`) y no pidieron la baja;
 * - una invitación por semana, con botón «No escribir más», y «BAJA» escrito también funciona;
 * - a un número desconocido se le contesta como mucho una vez al día.
 */
import type { Status } from "@/lib/status";
import { REPLIES, inviteMessage, stockQuestion, textMessage, type Incoming } from "@/lib/whatsapp";
import { env } from "@/lib/env";
import { recomputeAvailability } from "@/server/availability-core";
import { db } from "@/server/db";
import { enqueueAlerts } from "@/server/queue";
import { redis } from "@/server/redis";
import { sendWhatsapp } from "@/server/whatsapp-api";
import { refreshPages } from "./refresh-pages";

/** Una ronda de preguntas vive lo mismo que la ventana gratis de WhatsApp: 24 h. */
const SESSION_TTL = 24 * 60 * 60;
type Session = { branchId: number; pending: number[]; total: number };
const sessionKey = (phone: string) => `wa:s:${phone}`;

async function ready() {
  if (redis.status === "wait") await redis.connect();
}

/** Una vez por clave y período (mensajes repetidos de Meta, avisos a desconocidos). */
async function once(key: string, seconds: number) {
  await ready();
  return (await redis.set(key, "1", "EX", seconds, "NX")) === "OK";
}

async function getSession(phone: string): Promise<Session | null> {
  await ready();
  const raw = await redis.get(sessionKey(phone));
  return raw ? (JSON.parse(raw) as Session) : null;
}

async function saveSession(phone: string, session: Session | null) {
  await ready();
  if (session) await redis.set(sessionKey(phone), JSON.stringify(session), "EX", SESSION_TTL);
  else await redis.del(sessionKey(phone));
}

/** Los medicamentos que se preguntan: los escasos en la CSS. */
async function questionMeds() {
  const meds = await db.medication.findMany({
    where: { scarceInCss: true },
    select: { id: true, activeIngredient: true, strength: true, form: true },
    orderBy: [{ activeIngredient: "asc" }, { strength: "asc" }],
  });
  return meds.map((m) => ({
    id: m.id,
    label: `${m.activeIngredient} ${m.strength} (${m.form.toLowerCase()})`,
  }));
}

async function askNext(phone: string, session: Session) {
  const next = session.pending[0];
  if (next == null) {
    await saveSession(phone, null);
    await sendWhatsapp(textMessage(phone, REPLIES.done));
    return;
  }
  const med = (await questionMeds()).find((m) => m.id === next);
  if (!med) {
    // Dejó de ser escaso entre una pregunta y otra: se salta.
    await askNext(phone, { ...session, pending: session.pending.slice(1) });
    return;
  }
  await saveSession(phone, session);
  await sendWhatsapp(
    stockQuestion(phone, med, {
      n: session.total - session.pending.length + 1,
      total: session.total,
    }),
  );
}

/** Guarda una respuesta como reporte de la farmacia, igual que un reporte de llamada. */
async function saveAnswer(branchId: number, medicationId: number, status: Status) {
  const med = await db.medication.findUnique({ where: { id: medicationId }, select: { id: true } });
  if (!med) return;
  const reportId = await db.$transaction(async (tx) => {
    const r = await tx.report.create({
      data: { branchId, medicationId, status, source: "PHARMACY" },
      select: { id: true },
    });
    const next = await recomputeAvailability(tx, branchId, medicationId);
    return next && next.status !== "OUT" ? r.id : null;
  });
  if (reportId) await enqueueAlerts(reportId).catch((e) => console.warn("enqueueAlerts:", e));
  await refreshPages([medicationId]);
}

/** Un mensaje que llegó al webhook. Devuelve qué se hizo (para el log del worker). */
export async function handleIncoming(msg: Incoming): Promise<string> {
  if (!(await once(`wa:m:${msg.id}`, 2 * 24 * 60 * 60))) return "repetido";

  const branch = await db.branch.findUnique({
    where: { whatsapp: msg.from },
    select: { id: true, whatsappOptOutAt: true },
  });
  if (!branch) {
    if (await once(`wa:u:${msg.from}`, 24 * 60 * 60)) {
      await sendWhatsapp(textMessage(msg.from, REPLIES.unknown));
    }
    return "número desconocido";
  }

  if (msg.kind === "stop" || (msg.kind === "invite" && msg.answer === "BAJA")) {
    await db.branch.update({ where: { id: branch.id }, data: { whatsappOptOutAt: new Date() } });
    await saveSession(msg.from, null);
    await sendWhatsapp(textMessage(msg.from, REPLIES.stop));
    return `baja de la sucursal ${branch.id}`;
  }

  if (msg.kind === "invite" && msg.answer === "LUEGO") {
    await sendWhatsapp(textMessage(msg.from, REPLIES.later));
    return `sucursal ${branch.id}: más tarde`;
  }

  if (msg.kind === "invite") {
    // Tocó «Sí»: si antes se había dado de baja, vuelve a aceptar.
    if (branch.whatsappOptOutAt) {
      await db.branch.update({ where: { id: branch.id }, data: { whatsappOptOutAt: null } });
    }
    const meds = await questionMeds();
    await askNext(msg.from, {
      branchId: branch.id,
      pending: meds.map((m) => m.id),
      total: meds.length,
    });
    return `sucursal ${branch.id}: empieza (${meds.length} preguntas)`;
  }

  if (msg.kind === "stock") {
    await saveAnswer(branch.id, msg.medicationId, msg.status);
    const session = await getSession(msg.from);
    if (session && session.branchId === branch.id) {
      await askNext(msg.from, {
        ...session,
        pending: session.pending.filter((id) => id !== msg.medicationId),
      });
    } else {
      await sendWhatsapp(textMessage(msg.from, REPLIES.done));
    }
    return `sucursal ${branch.id}: medicamento ${msg.medicationId} = ${msg.status}`;
  }

  if (await once(`wa:h:${msg.from}`, 6 * 60 * 60)) {
    await sendWhatsapp(textMessage(msg.from, REPLIES.help));
  }
  return `sucursal ${branch.id}: otro mensaje`;
}

/** Sucursales que aceptaron y no pidieron la baja (las únicas a las que se escribe). */
function invitable(branchId?: number) {
  return db.branch.findMany({
    where: {
      ...(branchId ? { id: branchId } : {}),
      whatsapp: { not: null },
      whatsappOptInAt: { not: null },
      whatsappOptOutAt: null,
    },
    select: { id: true, whatsapp: true, name: true, chain: { select: { name: true } } },
    orderBy: { id: "asc" },
  });
}

/** Invitación semanal a una sucursal (o a todas las que aceptaron). */
export async function sendInvites(branchId?: number): Promise<string> {
  const branches = await invitable(branchId);
  let sent = 0;
  for (const b of branches) {
    try {
      await sendWhatsapp(
        inviteMessage(b.whatsapp!, env.WHATSAPP_TEMPLATE, `${b.chain.name} ${b.name}`),
      );
      sent++;
    } catch (error) {
      console.error(`✗ WhatsApp a la sucursal ${b.id}:`, (error as Error).message);
    }
    // Despacio: un mensaje por segundo es de sobra y no parece una ráfaga de spam.
    if (branches.length > 1) await new Promise((r) => setTimeout(r, 1_000));
  }
  return `${sent} de ${branches.length} invitaciones`;
}
