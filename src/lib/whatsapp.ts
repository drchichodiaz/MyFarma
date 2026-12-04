/**
 * Bot de WhatsApp: reglas puras (sin red, sin DB, sin Next) para leer lo que manda Meta y armar
 * lo que respondemos. Lo usan la ruta del webhook y el worker.
 *
 * Farmacias: el lunes le llega a cada una que aceptó una plantilla con tres botones
 * (Sí / Ahora no / No escribir más). Si toca «Sí», recibe un mensaje por medicamento escaso
 * con tres botones (Hay / Pocas / No hay); cada toque es un reporte.
 *
 * Pacientes (cualquier otro número): escriben un medicamento y el bot dice dónde lo han
 * reportado; «Avísame cuando haya» crea una alerta que llega por WhatsApp.
 */
import { normalize } from "./text";
import { timeAgo } from "./format";
import type { Status } from "./status";

/** Lo que llevan los botones de la plantilla semanal (`payload`). */
export const INVITE = { yes: "SI", later: "LUEGO", stop: "BAJA" } as const;

/** Número del bot (público: va en la web). */
export const BOT_NUMBER = "50760030522";

/** Enlace para abrir el chat con el bot, con un mensaje ya escrito ("Hola, busco losartán 50 mg"). */
export const botLink = (text?: string) =>
  `https://wa.me/${BOT_NUMBER}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** Palabras que, escritas, piden no recibir más mensajes. */
const STOP_WORDS = /\b(baja|stop|no (me )?escrib\w*( m[aá]s)?|no molest\w*)\b/i;

/**
 * Número de Panamá → formato que usa WhatsApp ("50766394993"), o null si no es un celular.
 * Acepta "6639-4993", "+507 6639 4993", "507-6639-4993".
 */
export function panamaWhatsapp(input: string | null | undefined): string | null {
  const digits = (input ?? "").replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("507") ? digits.slice(3) : digits;
  return /^6\d{7}$/.test(local) ? `507${local}` : null;
}

/** "50766394993" → "+507 6639-4993" (para mostrar). */
export function formatWhatsapp(wa: string) {
  const local = wa.replace(/^507/, "");
  return `+507 ${local.slice(0, 4)}-${local.slice(4)}`;
}

/** Un mensaje entrante, ya leído. */
export type Incoming = { id: string; from: string } & (
  | { kind: "invite"; answer: (typeof INVITE)[keyof typeof INVITE] }
  | { kind: "stock"; medicationId: number; status: Status }
  | { kind: "stop" }
  /** Texto libre: para un paciente, lo que busca. */
  | { kind: "text"; body: string }
  /** Eligió un medicamento de la lista. */
  | { kind: "pick"; medicationId: number }
  /** «Avísame cuando haya». */
  | { kind: "subscribe"; medicationId: number }
  /** «Ver las más cercanas»: hay que pedirle la ubicación. */
  | { kind: "near"; medicationId: number }
  | { kind: "location"; lat: number; lng: number }
  /** «Ya no avisarme», desde el aviso de una alerta. */
  | { kind: "alertOff"; alertId: string }
  | { kind: "other" }
);

const STATUSES: Status[] = ["AVAILABLE", "LOW", "OUT"];

/** Id del botón de existencia: "st:<medicationId>:<estado>". */
export const stockButtonId = (medicationId: number, status: Status) =>
  `st:${medicationId}:${status}`;

function parseStockId(id: string) {
  const m = /^st:(\d+):(AVAILABLE|LOW|OUT)$/.exec(id);
  if (!m) return null;
  const status = STATUSES.find((s) => s === m[2]);
  return status ? { medicationId: Number(m[1]), status } : null;
}

type WebhookMessage = {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  interactive?: { type?: string; button_reply?: { id?: string }; list_reply?: { id?: string } };
  location?: { latitude?: number; longitude?: number };
};

// Ids de los botones y filas que armamos nosotros (Meta los devuelve tal cual).
export const pickId = (medicationId: number) => `med:${medicationId}`;
export const subscribeId = (medicationId: number) => `alert:${medicationId}`;
export const nearId = (medicationId: number) => `near:${medicationId}`;
export const alertOffPayload = (alertId: string) => `off:${alertId}`;

type Reply = Incoming extends infer T
  ? T extends unknown
    ? Omit<T, "id" | "from">
    : never
  : never;

/** Botón o fila tocada → lo que significa. */
function parseReplyId(id: string): Reply {
  const stock = parseStockId(id);
  if (stock) return { kind: "stock", ...stock };
  const m = /^(med|alert|near):(\d+)$/.exec(id);
  if (m) {
    const medicationId = Number(m[2]);
    if (m[1] === "med") return { kind: "pick", medicationId };
    if (m[1] === "alert") return { kind: "subscribe", medicationId };
    return { kind: "near", medicationId };
  }
  return { kind: "other" };
}

/**
 * Cuerpo del webhook de la Cloud API → mensajes entrantes. Ignora estados de entrega
 * («enviado», «leído») y lo que no reconoce; nunca lanza error.
 */
export function parseWebhook(body: unknown): Incoming[] {
  const out: Incoming[] = [];
  const entries = (
    body as { entry?: { changes?: { value?: { messages?: WebhookMessage[] } }[] }[] }
  )?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    for (const change of entry?.changes ?? []) {
      for (const msg of change?.value?.messages ?? []) {
        if (typeof msg?.id !== "string" || typeof msg.from !== "string") continue;
        const base = { id: msg.id, from: msg.from.replace(/\D/g, "") };
        out.push({ ...base, ...parseOne(msg) } as Incoming);
      }
    }
  }
  return out;
}

function parseOne(msg: WebhookMessage): Reply {
  if (msg.type === "button") {
    const payload = msg.button?.payload ?? "";
    const answer = Object.values(INVITE).find((v) => v === payload);
    if (answer) return { kind: "invite", answer };
    const off = /^off:(\w+)$/.exec(payload);
    return off ? { kind: "alertOff", alertId: off[1]! } : { kind: "other" };
  }
  if (msg.type === "interactive") {
    const id = msg.interactive?.button_reply?.id ?? msg.interactive?.list_reply?.id;
    return id ? parseReplyId(id) : { kind: "other" };
  }
  if (msg.type === "location") {
    const { latitude: lat, longitude: lng } = msg.location ?? {};
    return typeof lat === "number" && typeof lng === "number"
      ? { kind: "location", lat, lng }
      : { kind: "other" };
  }
  if (msg.type === "text") {
    const body = (msg.text?.body ?? "").trim();
    if (STOP_WORDS.test(body)) return { kind: "stop" };
    return body ? { kind: "text", body: body.slice(0, 200) } : { kind: "other" };
  }
  return { kind: "other" };
}

/**
 * Mensajes nuestros que Meta no pudo entregar (llegan por el mismo webhook, como «statuses»).
 * Sirve para el log: sin esto, un envío aceptado por la API que después falla no se ve.
 */
export function failedStatuses(body: unknown): { to: string; code: number; title: string }[] {
  type S = { status?: string; recipient_id?: string; errors?: { code?: number; title?: string }[] };
  const entries = (body as { entry?: { changes?: { value?: { statuses?: S[] } }[] }[] })?.entry;
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((e) =>
    (e?.changes ?? []).flatMap((c) =>
      (c?.value?.statuses ?? [])
        .filter((st) => st?.status === "failed")
        .map((st) => ({
          // Solo los últimos 4 dígitos: el log no necesita el número completo.
          to: `…${(st.recipient_id ?? "").slice(-4)}`,
          code: st.errors?.[0]?.code ?? 0,
          title: st.errors?.[0]?.title ?? "sin detalle",
        })),
    ),
  );
}

// ── Lo que escribe un paciente ──

/** Saludos y muletillas que no son parte del nombre del medicamento. */
const FILLER = new Set(
  (
    "hola holi buenas buenos buen dia dias tarde tardes noche noches saludos hey hi hello ola " +
    "busco buscando estoy ando necesito necesitamos quiero quisiera queria tienen tiene hay " +
    "donde consigo conseguir encuentro encontrar comprar alguien sabe saben sera habra " +
    "el la los las lo de del un una unos unas por favor porfa pls me mi para que en y a o " +
    "si se con sin medicamento medicamentos medicina medicinas pastilla pastillas info " +
    "informacion ayuda menu inicio gracias ok"
  ).split(" "),
);

/**
 * Lo que hay que buscar en lo que escribió ("Hola, busco metotrexato por favor" → "metotrexato").
 * Vacío si solo saludó o pidió ayuda.
 */
export function searchTerms(text: string): string {
  return normalize(text.replace(/[^\p{L}\p{N}\s.,/-]/gu, " "))
    .replace(/[.,]+(\s|$)/g, " ")
    .split(" ")
    .filter((w) => w && !FILLER.has(w))
    .join(" ")
    .trim();
}

/** "Metotrexato 2.5 mg (tabletas)". */
export const medLabel = (m: { activeIngredient: string; strength: string; form: string }) =>
  `${m.activeIngredient} ${m.strength} (${m.form.toLowerCase()})`;

/** Una sucursal con existencia, para la respuesta. */
export type BotBranch = {
  label: string;
  status: Status;
  confirmedAt: Date;
  /** Distancia, si el paciente mandó su ubicación. */
  meters: number | null;
};

/** Solo se cuentan los reportes de este último tiempo: un «hay» viejo no ayuda a nadie. */
export const BOT_MAX_AGE_DAYS = 30;
/** Radio de un aviso pedido con ubicación. Sin ubicación, el aviso es para todo el país. */
export const BOT_ALERT_KM = 10;
export const NATIONWIDE = { label: "todo Panamá", lat: 8.45, lng: -80.1, radiusKm: 400 } as const;

/** Respuesta a «¿hay X?»: dónde lo han reportado, del más cercano o del más reciente. */
export function availabilityText(
  med: { label: string; url: string },
  rows: BotBranch[],
  total: number,
  now: number,
) {
  const head = `*${med.label}*`;
  if (!rows.length) {
    return `${head}\nNadie ha reportado que haya en los últimos ${BOT_MAX_AGE_DAYS} días.\n\nToque «Avísame cuando haya» y le escribo apenas alguien lo reporte.`;
  }
  const lines = rows.map((r) => {
    const parts = [
      `${r.status === "LOW" ? "🟡" : "✅"} ${r.label}`,
      r.status === "LOW" ? "quedan pocas" : null,
      r.meters != null ? `a ${(r.meters / 1000).toFixed(1)} km` : null,
      timeAgo(r.confirmedAt, now),
    ];
    return parts.filter(Boolean).join(" · ");
  });
  const more = total > rows.length ? `\n…y ${total - rows.length} más.` : "";
  const where = total === 1 ? "1 farmacia" : `${total} farmacias`;
  return `${head}\nHay reportes en ${where} (últimos ${BOT_MAX_AGE_DAYS} días):\n\n${lines.join("\n")}${more}\n\nMapa, teléfonos y cómo llegar: ${med.url}\nLlame antes de ir: la existencia cambia rápido.`;
}

// ── Mensajes que enviamos (cuerpo para POST /{phone-number-id}/messages) ──

/** Plantilla semanal (la aprueba Meta; ver scripts/whatsapp-template.ts). */
export function inviteMessage(to: string, template: string, branchLabel: string) {
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: template,
      language: { code: "es" },
      components: [
        { type: "body", parameters: [{ type: "text", text: branchLabel }] },
        ...Object.values(INVITE).map((payload, index) => ({
          type: "button",
          sub_type: "quick_reply",
          index: String(index),
          parameters: [{ type: "payload", payload }],
        })),
      ],
    },
  };
}

/** Pregunta por un medicamento, con los tres botones de existencia. */
export function stockQuestion(
  to: string,
  med: { id: number; label: string },
  position: { n: number; total: number },
) {
  return {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: `(${position.n}/${position.total}) ¿Tienen *${med.label}* hoy?` },
      action: {
        buttons: [
          { type: "reply", reply: { id: stockButtonId(med.id, "AVAILABLE"), title: "Hay" } },
          { type: "reply", reply: { id: stockButtonId(med.id, "LOW"), title: "Pocas" } },
          { type: "reply", reply: { id: stockButtonId(med.id, "OUT"), title: "No hay" } },
        ],
      },
    },
  };
}

export function textMessage(to: string, body: string) {
  return { messaging_product: "whatsapp", to, type: "text", text: { body } };
}

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Texto con hasta 3 botones (título de 20 caracteres como mucho). */
export function buttonsMessage(to: string, body: string, buttons: { id: string; title: string }[]) {
  if (!buttons.length) return textMessage(to, body);
  return {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: cut(body, 1024) },
      action: {
        buttons: buttons
          .slice(0, 3)
          .map((b) => ({ type: "reply", reply: { id: b.id, title: cut(b.title, 20) } })),
      },
    },
  };
}

/** Varios medicamentos posibles: lista para elegir (hasta 10). */
export function pickList(
  to: string,
  meds: { id: number; activeIngredient: string; strength: string; form: string }[],
) {
  return {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: PATIENT.pick },
      action: {
        button: "Ver opciones",
        sections: [
          {
            title: "Medicamentos",
            rows: meds.slice(0, 10).map((m) => ({
              id: pickId(m.id),
              title: cut(`${m.activeIngredient} ${m.strength}`, 24),
              description: cut(medLabel(m), 72),
            })),
          },
        ],
      },
    },
  };
}

/** Botón nativo de WhatsApp «Enviar ubicación». */
export function locationRequest(to: string) {
  return {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "location_request_message",
      body: { text: PATIENT.askLocation },
      action: { name: "send_location" },
    },
  };
}

/** Botones bajo la respuesta de un medicamento. */
export const BUTTONS = {
  subscribe: (medicationId: number) => ({
    id: subscribeId(medicationId),
    title: "Avísame cuando haya",
  }),
  near: (medicationId: number) => ({ id: nearId(medicationId), title: "Ver las más cercanas" }),
};

/**
 * Aviso de una alerta (plantilla de utilidad, la aprueba Meta; ver scripts/whatsapp-template.ts):
 * {{1}} medicamento, {{2}} sucursal, {{3}} estado y distancia, {{4}} enlace. El botón
 * «Ya no avisarme» lleva el id de la alerta.
 */
export function alertMessage(
  to: string,
  template: string,
  p: { medName: string; branchLabel: string; detail: string; url: string; alertId: string },
) {
  // Meta no acepta saltos de línea ni tabulaciones en los parámetros.
  const flat = (t: string) => t.replace(/\s+/g, " ").trim();
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: template,
      language: { code: "es" },
      components: [
        {
          type: "body",
          parameters: [p.medName, p.branchLabel, p.detail, p.url].map((text) => ({
            type: "text",
            text: flat(text),
          })),
        },
        {
          type: "button",
          sub_type: "quick_reply",
          index: "0",
          parameters: [{ type: "payload", payload: alertOffPayload(p.alertId) }],
        },
      ],
    },
  };
}

export const REPLIES = {
  done: "¡Gracias! Ya se ve en myfarma.net y les avisa a los pacientes que lo buscan. Le escribimos de nuevo la próxima semana.",
  later: "Entendido, le escribimos la próxima semana. ¡Gracias!",
  stop: "Listo, no le escribiremos más. Si cambia de opinión, escríbanos a hola@myfarma.net.",
  help: "Para responder, use los botones de los mensajes. Si no quiere recibir más, escriba BAJA.",
} as const;

/** Respuestas a pacientes. */
export const PATIENT = {
  welcome:
    "Hola 👋 Este es el WhatsApp de MyFarma. Escríbame el nombre de un medicamento (por ejemplo *metotrexato* o *insulina glargina*) y le digo en qué farmacias de Panamá lo han reportado. Es gratis.",
  notFound: (query: string, url: string) =>
    `No encontré «${query}» entre los medicamentos de MyFarma. Pruebe con el nombre del principio activo (por ejemplo *losartán*) o vea la lista completa en ${url}`,
  pick: "Encontré varios. ¿Cuál busca?",
  askLocation:
    "Envíe su ubicación y le muestro las farmacias más cercanas. Solo la uso para buscar cerca de usted.",
  locationNoMed: "Gracias. Ahora escríbame el medicamento que busca.",
  subscribed: (med: string, nationwide: boolean) =>
    nationwide
      ? `Listo 🔔 Le escribo apenas alguien reporte que hay *${med}* en cualquier farmacia de Panamá. Para cancelar, toque «Ya no avisarme» en el aviso o escriba BAJA.`
      : `Listo 🔔 Le escribo apenas alguien reporte que hay *${med}* a menos de ${BOT_ALERT_KM} km de su ubicación. Para cancelar, toque «Ya no avisarme» en el aviso o escriba BAJA.`,
  alreadySubscribed: (med: string) =>
    `Ya tiene un aviso para *${med}*. Le escribo apenas alguien lo reporte.`,
  tooMany: (max: number) =>
    `Ya tiene ${max} avisos, el máximo. Escriba BAJA para borrarlos todos o toque «Ya no avisarme» en uno de ellos.`,
  alertOff: "Listo, ya no le aviso de ese medicamento.",
  stop: "Listo, borré sus avisos y su número. Si nos vuelve a escribir, empezamos de cero.",
} as const;
