import "server-only";
import { env } from "@/lib/env";

/** El bot está configurado (token + número). Sin esto no se envía nada. */
export const whatsappEnabled = Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);

/**
 * Envía un mensaje por la Cloud API de Meta (cuerpos armados en src/lib/whatsapp.ts).
 * Sin dependencias de Next: lo usa el worker.
 */
export async function sendWhatsapp(message: object): Promise<void> {
  if (!whatsappEnabled) throw new Error("WhatsApp no está configurado");
  const url = `${env.WHATSAPP_API_BASE}/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    // El cuerpo de error de Meta trae código y motivo; nunca el token.
    const detail = await res.text().catch(() => "");
    throw new Error(`WhatsApp ${res.status}: ${detail.slice(0, 300)}`);
  }
}
