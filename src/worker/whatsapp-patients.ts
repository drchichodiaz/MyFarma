/**
 * Bot de WhatsApp para pacientes: cualquier número que no es de una sucursal.
 *
 *   «metotrexato» → dónde lo han reportado (del más reciente, o del más cercano si mandó su
 *   ubicación) + botones «Avísame cuando haya» y «Ver las más cercanas».
 *
 * Todo lo que se responde aquí va dentro de la ventana de 24 h que abre el paciente al escribir:
 * Meta no lo cobra. Lo único que sale fuera de esa ventana es el aviso de una alerta
 * (plantilla, ver dispatch-alerts.ts).
 *
 * Datos: el número solo se guarda si pide «Avísame» (en `alerts.whatsapp`). «BAJA» lo borra todo.
 */
import { Prisma } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import type { Status } from "@/lib/status";
import {
  BOT_ALERT_KM,
  BOT_MAX_AGE_DAYS,
  BUTTONS,
  NATIONWIDE,
  PATIENT,
  availabilityText,
  buttonsMessage,
  locationRequest,
  medLabel,
  pickList,
  searchTerms,
  textMessage,
  type BotBranch,
  type Incoming,
} from "@/lib/whatsapp";
import { ALERT_LIMITS } from "@/server/alert-links";
import { db } from "@/server/db";
import { searchMedications } from "@/server/search-core";
import { sendWhatsapp } from "@/server/whatsapp-api";
import { del, getJson, setJson, underLimit } from "./whatsapp-redis";

/** Lo que recordamos de la conversación por 24 h: el último medicamento y su ubicación. */
type State = { medId?: number; loc?: { lat: number; lng: number } };
const stateKey = (phone: string) => `wa:p:${phone}`;
const STATE_TTL = 24 * 60 * 60;

/** Un número que escribe sin parar no nos hace gastar consultas: 30 mensajes cada 10 min. */
const RATE = { max: 30, seconds: 10 * 60 };

async function getState(phone: string) {
  return (await getJson<State>(stateKey(phone))) ?? {};
}

async function sendText(to: string, body: string) {
  await sendWhatsapp(textMessage(to, body));
}

/** Sucursales con existencia reciente: las más cercanas o las más recientes. Una consulta. */
async function branchesWith(medicationId: number, loc: State["loc"]) {
  const meters = loc
    ? Prisma.sql`ST_Distance(b.location, ST_SetSRID(ST_MakePoint(${loc.lng}, ${loc.lat}), 4326)::geography)::float`
    : Prisma.sql`NULL::float`;
  const order = loc ? Prisma.sql`meters ASC` : Prisma.sql`a.confirmed_at DESC`;
  const rows = await db.$queryRaw<(BotBranch & { total: number })[]>`
    SELECT c.name || ' ' || b.name AS label, a.status::text AS status,
           a.confirmed_at AS "confirmedAt", ${meters} AS meters,
           COUNT(*) OVER ()::int AS total
    FROM availability a
    JOIN branches b ON b.id = a.branch_id
    JOIN chains c ON c.id = b.chain_id
    WHERE a.medication_id = ${medicationId}
      AND a.status IN ('AVAILABLE', 'LOW')
      AND a.confirmed_at > now() - make_interval(days => ${BOT_MAX_AGE_DAYS})
    ORDER BY ${order}
    LIMIT 5`;
  return {
    rows: rows.map((r) => ({ ...r, status: r.status as Status })),
    total: rows[0]?.total ?? 0,
  };
}

/** Respuesta sobre un medicamento, con los botones que tengan sentido. */
async function answerMed(phone: string, medicationId: number, state: State) {
  const med = await db.medication.findUnique({
    where: { id: medicationId },
    select: { id: true, slug: true, activeIngredient: true, strength: true, form: true },
  });
  if (!med) {
    await sendText(phone, PATIENT.welcome);
    return "medicamento inexistente";
  }
  const [{ rows, total }, existing] = await Promise.all([
    branchesWith(med.id, state.loc),
    db.alert.findUnique({
      where: { whatsapp_medicationId: { whatsapp: phone, medicationId: med.id } },
      select: { id: true },
    }),
  ]);
  const body = availabilityText(
    { label: medLabel(med), url: `${env.PUBLIC_URL}/m/${med.slug}` },
    rows,
    total,
    Date.now(),
  );
  const buttons = [
    ...(existing ? [] : [BUTTONS.subscribe(med.id)]),
    ...(total > 0 && !state.loc ? [BUTTONS.near(med.id)] : []),
  ];
  await setJson(stateKey(phone), { ...state, medId: med.id }, STATE_TTL);
  await sendWhatsapp(buttonsMessage(phone, body, buttons));
  return `paciente: ${med.slug} (${total} con existencia${state.loc ? ", con ubicación" : ""})`;
}

/** «Avísame cuando haya»: alerta por WhatsApp, cerca de su ubicación o en todo el país. */
async function subscribe(phone: string, medicationId: number, state: State) {
  const med = await db.medication.findUnique({
    where: { id: medicationId },
    select: { id: true, activeIngredient: true, strength: true, form: true },
  });
  if (!med) return "medicamento inexistente";
  const label = medLabel(med);

  const existing = await db.alert.findUnique({
    where: { whatsapp_medicationId: { whatsapp: phone, medicationId } },
    select: { id: true },
  });
  if (existing) {
    await sendText(phone, PATIENT.alreadySubscribed(label));
    return "paciente: ya tenía el aviso";
  }
  if ((await db.alert.count({ where: { whatsapp: phone } })) >= ALERT_LIMITS.perUser) {
    await sendText(phone, PATIENT.tooMany(ALERT_LIMITS.perUser));
    return "paciente: máximo de avisos";
  }

  // Como en la web: el punto se guarda redondeado (~100 m).
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const where = state.loc
    ? {
        lat: round(state.loc.lat),
        lng: round(state.loc.lng),
        placeLabel: "su ubicación",
        radiusKm: BOT_ALERT_KM,
      }
    : {
        lat: NATIONWIDE.lat,
        lng: NATIONWIDE.lng,
        placeLabel: NATIONWIDE.label,
        radiusKm: NATIONWIDE.radiusKm,
      };
  await db.alert.create({
    data: { whatsapp: phone, medicationId, channels: ["WHATSAPP"], ...where },
  });
  await sendText(phone, PATIENT.subscribed(label, !state.loc));
  return `paciente: aviso de ${medicationId} (${where.placeLabel})`;
}

/** Lo que escribió o tocó un paciente. Devuelve qué se hizo (para el log del worker). */
export async function handlePatient(msg: Incoming): Promise<string> {
  const phone = msg.from;
  if (!(await underLimit(`wa:r:${phone}`, RATE.max, RATE.seconds))) return "paciente: demasiados";
  const state = await getState(phone);

  switch (msg.kind) {
    case "text": {
      const terms = searchTerms(msg.body);
      if (!terms) {
        await sendText(phone, PATIENT.welcome);
        return "paciente: saludo";
      }
      const hits = await searchMedications(terms, 10);
      if (hits.length === 0) {
        await sendText(phone, PATIENT.notFound(terms, env.PUBLIC_URL));
        return `paciente: sin resultados para «${terms}»`;
      }
      if (hits.length === 1) return answerMed(phone, hits[0]!.id, state);
      await sendWhatsapp(pickList(phone, hits));
      return `paciente: ${hits.length} opciones para «${terms}»`;
    }
    case "pick":
      return answerMed(phone, msg.medicationId, state);
    case "near":
      await setJson(stateKey(phone), { ...state, medId: msg.medicationId }, STATE_TTL);
      await sendWhatsapp(locationRequest(phone));
      return "paciente: pide ubicación";
    case "location": {
      const next = { ...state, loc: { lat: msg.lat, lng: msg.lng } };
      await setJson(stateKey(phone), next, STATE_TTL);
      if (next.medId) return answerMed(phone, next.medId, next);
      await sendText(phone, PATIENT.locationNoMed);
      return "paciente: ubicación sin medicamento";
    }
    case "subscribe":
      return subscribe(phone, msg.medicationId, state);
    case "alertOff": {
      const { count } = await db.alert.deleteMany({
        where: { id: msg.alertId, whatsapp: phone },
      });
      await sendText(phone, PATIENT.alertOff);
      return `paciente: borró ${count} aviso`;
    }
    case "stop": {
      const { count } = await db.alert.deleteMany({ where: { whatsapp: phone } });
      await del(stateKey(phone));
      await sendText(phone, PATIENT.stop);
      return `paciente: baja (${count} avisos borrados)`;
    }
    default:
      await sendText(phone, PATIENT.welcome);
      return "paciente: otro mensaje";
  }
}
