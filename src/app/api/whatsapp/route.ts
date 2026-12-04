import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { failedStatuses, parseWebhook } from "@/lib/whatsapp";
import { enqueueWhatsapp } from "@/server/queue";

/**
 * Webhook del bot de WhatsApp (Cloud API de Meta), URL a configurar en Meta:
 * https://myfarma.net/api/whatsapp
 *
 * GET: Meta verifica la URL (hub.verify_token = WHATSAPP_VERIFY_TOKEN).
 * POST: mensajes entrantes. Solo se acepta lo firmado con WHATSAPP_APP_SECRET; cada mensaje va a
 * la cola y lo atiende el worker (src/worker/whatsapp.ts). Se responde rápido para que Meta no
 * reintente.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = params.get("hub.verify_token") ?? "";
  if (
    !env.WHATSAPP_VERIFY_TOKEN ||
    params.get("hub.mode") !== "subscribe" ||
    !same(token, env.WHATSAPP_VERIFY_TOKEN)
  ) {
    return new Response("No autorizado", { status: 403 });
  }
  return new Response(params.get("hub.challenge") ?? "", {
    headers: { "content-type": "text/plain" },
  });
}

export async function POST(request: Request) {
  if (!env.WHATSAPP_APP_SECRET) return new Response("No configurado", { status: 404 });
  const raw = await request.text();
  const expected = `sha256=${createHmac("sha256", env.WHATSAPP_APP_SECRET).update(raw).digest("hex")}`;
  if (!same(request.headers.get("x-hub-signature-256") ?? "", expected)) {
    return new Response("Firma inválida", { status: 401 });
  }

  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("JSON inválido", { status: 400 });
  }
  for (const f of failedStatuses(body)) {
    console.warn(`WhatsApp no entregado a ${f.to}: ${f.code} ${f.title}`);
  }
  // Si la cola falla, 500: Meta reintenta y el id del mensaje evita duplicados.
  for (const message of parseWebhook(body)) {
    await enqueueWhatsapp({ type: "incoming", message });
  }
  return new Response("ok");
}

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
