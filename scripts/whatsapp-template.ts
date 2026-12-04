/**
 * Crea en Meta la plantilla del WhatsApp semanal (la tiene que aprobar Meta, suele tardar minutos).
 *
 *   pnpm wa:template <WABA_ID>          → la crea (o dice si ya existe) y muestra su estado
 *   pnpm wa:template <WABA_ID> --dry    → solo muestra lo que enviaría
 *
 * WABA_ID = identificador de la cuenta de WhatsApp Business (Meta → WhatsApp → Configuración de la
 * API). Usa WHATSAPP_TOKEN, WHATSAPP_TEMPLATE y WHATSAPP_API_VERSION del .env.
 */
import { env } from "@/lib/env";

const template = {
  name: env.WHATSAPP_TEMPLATE,
  language: "es",
  category: "UTILITY",
  components: [
    {
      type: "BODY",
      text: "Hola, le escribe MyFarma (myfarma.net), el buscador gratuito de medicamentos para pacientes en Panamá. ¿Nos ayuda a confirmar la existencia de esta semana en {{1}}? Son unas pocas preguntas de un toque.",
      example: { body_text: [["Farmacia Los Pueblos"]] },
    },
    { type: "FOOTER", text: "Escriba BAJA para no recibir más mensajes." },
    {
      type: "BUTTONS",
      buttons: [
        { type: "QUICK_REPLY", text: "Sí, responder" },
        { type: "QUICK_REPLY", text: "Ahora no" },
        { type: "QUICK_REPLY", text: "No escribir más" },
      ],
    },
  ],
};

async function main() {
  const waba = process.argv[2];
  if (!waba || !/^\d+$/.test(waba)) throw new Error("Uso: pnpm wa:template <WABA_ID> [--dry]");
  if (process.argv.includes("--dry")) {
    console.log(JSON.stringify(template, null, 2));
    return;
  }
  if (!env.WHATSAPP_TOKEN) throw new Error("Falta WHATSAPP_TOKEN en el .env");
  const base = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${waba}/message_templates`;
  const headers = {
    authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
    "content-type": "application/json",
  };

  const existing = await fetch(`${base}?name=${encodeURIComponent(template.name)}`, { headers });
  const found = (await existing.json()) as { data?: { name: string; status: string }[] };
  const same = found.data?.find((t) => t.name === template.name);
  if (same) {
    console.log(`Ya existe «${same.name}»: ${same.status}`);
    return;
  }
  const res = await fetch(base, { method: "POST", headers, body: JSON.stringify(template) });
  const body = await res.json();
  if (!res.ok) throw new Error(`Meta respondió ${res.status}: ${JSON.stringify(body)}`);
  console.log(`Creada «${template.name}»:`, body);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
