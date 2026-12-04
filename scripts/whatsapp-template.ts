/**
 * Crea en Meta las plantillas del bot (las tiene que aprobar Meta, suele tardar minutos):
 * la invitación semanal a farmacias y el aviso de una alerta a pacientes.
 *
 *   pnpm wa:template <WABA_ID>          → las crea (o dice si ya existen) y muestra su estado
 *   pnpm wa:template <WABA_ID> --dry    → solo muestra lo que enviaría
 *
 * WABA_ID = identificador de la cuenta de WhatsApp Business (Meta → WhatsApp → Configuración de la
 * API). Usa WHATSAPP_TOKEN, WHATSAPP_TEMPLATE, WHATSAPP_ALERT_TEMPLATE y WHATSAPP_API_VERSION.
 *
 * Ojo con la categoría: un pie tipo «Escriba BAJA…» o un texto que «vende» hace que Meta la tome
 * como marketing. Los botones van en el orden en que el código manda sus payloads.
 */
import { env } from "@/lib/env";

const invite = {
  name: env.WHATSAPP_TEMPLATE,
  language: "es",
  category: "UTILITY",
  components: [
    {
      type: "BODY",
      text: "Su actualización semanal de existencia para {{1}} en MyFarma está pendiente. ¿Desea completarla ahora?",
      example: { body_text: [["Farmacia Los Pueblos"]] },
    },
    // Sin pie «Escriba BAJA…»: Meta lo toma como marketing. La baja escrita sigue funcionando.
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

const alert = {
  name: env.WHATSAPP_ALERT_TEMPLATE,
  language: "es",
  category: "UTILITY",
  components: [
    {
      type: "BODY",
      text: "Aviso que pidió en MyFarma: hay reporte de {{1}} en {{2}} ({{3}}). Detalles y cómo llegar: {{4}} Llame antes de ir, la existencia cambia rápido.",
      example: {
        body_text: [
          [
            "Metotrexato 2.5 mg",
            "Arrocha Los Pueblos",
            "Hay, a 2.1 km de su ubicación",
            "https://myfarma.net/m/metotrexato-2-5-mg-tabletas/arrocha-los-pueblos",
          ],
        ],
      },
    },
    { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Ya no avisarme" }] },
  ],
};

const templates = [invite, alert];

async function main() {
  const waba = process.argv[2];
  if (!waba || !/^\d+$/.test(waba)) throw new Error("Uso: pnpm wa:template <WABA_ID> [--dry]");
  if (process.argv.includes("--dry")) {
    console.log(JSON.stringify(templates, null, 2));
    return;
  }
  if (!env.WHATSAPP_TOKEN) throw new Error("Falta WHATSAPP_TOKEN en el .env");
  const base = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${waba}/message_templates`;
  const headers = {
    authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
    "content-type": "application/json",
  };

  for (const template of templates) {
    const existing = await fetch(`${base}?name=${encodeURIComponent(template.name)}`, { headers });
    const found = (await existing.json()) as { data?: { name: string; status: string }[] };
    const same = found.data?.find((t) => t.name === template.name);
    if (same) {
      console.log(`Ya existe «${same.name}»: ${same.status}`);
      continue;
    }
    const res = await fetch(base, { method: "POST", headers, body: JSON.stringify(template) });
    const body = await res.json();
    if (!res.ok) throw new Error(`Meta respondió ${res.status}: ${JSON.stringify(body)}`);
    console.log(`Creada «${template.name}»:`, body);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
