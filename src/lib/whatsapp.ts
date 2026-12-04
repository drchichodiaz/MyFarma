/**
 * Bot de WhatsApp para farmacias: reglas puras (sin red, sin DB, sin Next) para leer lo que
 * manda Meta y armar lo que respondemos. Lo usan la ruta del webhook y el worker.
 *
 * Flujo: el lunes le llega a cada farmacia que aceptó una plantilla con tres botones
 * (Sí / Ahora no / No escribir más). Si toca «Sí», recibe un mensaje por medicamento escaso
 * con tres botones (Hay / Pocas / No hay); cada toque es un reporte.
 */
import type { Status } from "./status";

/** Lo que llevan los botones de la plantilla semanal (`payload`). */
export const INVITE = { yes: "SI", later: "LUEGO", stop: "BAJA" } as const;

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
export type Incoming =
  | { id: string; from: string; kind: "invite"; answer: (typeof INVITE)[keyof typeof INVITE] }
  | { id: string; from: string; kind: "stock"; medicationId: number; status: Status }
  | { id: string; from: string; kind: "stop" }
  | { id: string; from: string; kind: "other" };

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
  interactive?: { type?: string; button_reply?: { id?: string } };
};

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
        if (msg.type === "button") {
          const payload = msg.button?.payload;
          const answer = Object.values(INVITE).find((v) => v === payload);
          out.push(answer ? { ...base, kind: "invite", answer } : { ...base, kind: "other" });
        } else if (msg.type === "interactive" && msg.interactive?.button_reply?.id) {
          const stock = parseStockId(msg.interactive.button_reply.id);
          out.push(stock ? { ...base, kind: "stock", ...stock } : { ...base, kind: "other" });
        } else if (msg.type === "text" && STOP_WORDS.test(msg.text?.body ?? "")) {
          out.push({ ...base, kind: "stop" });
        } else {
          out.push({ ...base, kind: "other" });
        }
      }
    }
  }
  return out;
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

export const REPLIES = {
  done: "¡Gracias! Ya se ve en myfarma.net y les avisa a los pacientes que lo buscan. Le escribimos de nuevo la próxima semana.",
  later: "Entendido, le escribimos la próxima semana. ¡Gracias!",
  stop: "Listo, no le escribiremos más. Si cambia de opinión, escríbanos a hola@myfarma.net.",
  unknown:
    "Hola, este es el WhatsApp de MyFarma para farmacias. Para cualquier consulta, escríbanos a hola@myfarma.net.",
  help: "Para responder, use los botones de los mensajes. Si no quiere recibir más, escriba BAJA.",
} as const;
