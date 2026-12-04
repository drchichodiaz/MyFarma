import { describe, expect, it } from "vitest";
import {
  INVITE,
  alertMessage,
  failedStatuses,
  availabilityText,
  buttonsMessage,
  formatWhatsapp,
  inviteMessage,
  panamaWhatsapp,
  parseWebhook,
  pickList,
  searchTerms,
  stockButtonId,
  stockQuestion,
} from "@/lib/whatsapp";

const hook = (...messages: object[]) => ({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ field: "messages", value: { messages } }] }],
});

describe("panamaWhatsapp", () => {
  it("acepta celulares de Panamá en cualquier formato", () => {
    expect(panamaWhatsapp("6639-4993")).toBe("50766394993");
    expect(panamaWhatsapp("+507 6639 4993")).toBe("50766394993");
    expect(panamaWhatsapp("507-6639-4993")).toBe("50766394993");
  });
  it("rechaza fijos, números cortos y vacíos", () => {
    expect(panamaWhatsapp("223-4567")).toBeNull();
    expect(panamaWhatsapp("+507 223-4567")).toBeNull();
    expect(panamaWhatsapp("6639")).toBeNull();
    expect(panamaWhatsapp(null)).toBeNull();
  });
  it("se muestra con prefijo y guion", () => {
    expect(formatWhatsapp("50766394993")).toBe("+507 6639-4993");
  });
});

describe("parseWebhook", () => {
  it("lee los botones de la plantilla semanal", () => {
    expect(
      parseWebhook(
        hook({ id: "m1", from: "50766394993", type: "button", button: { payload: INVITE.yes } }),
      ),
    ).toEqual([{ id: "m1", from: "50766394993", kind: "invite", answer: "SI" }]);
  });

  it("lee el botón de existencia de un medicamento", () => {
    const id = stockButtonId(12, "LOW");
    expect(
      parseWebhook(
        hook({
          id: "m2",
          from: "50766394993",
          type: "interactive",
          interactive: { type: "button_reply", button_reply: { id, title: "Pocas" } },
        }),
      ),
    ).toEqual([{ id: "m2", from: "50766394993", kind: "stock", medicationId: 12, status: "LOW" }]);
  });

  it("«BAJA» o «no me escriban más» es darse de baja; otro texto es texto", () => {
    const [a, b, c] = parseWebhook(
      hook(
        { id: "a", from: "1", type: "text", text: { body: "BAJA" } },
        { id: "b", from: "1", type: "text", text: { body: "Por favor no me escriban más" } },
        { id: "c", from: "1", type: "text", text: { body: "Hola, ¿quién es?" } },
      ),
    );
    expect(a!.kind).toBe("stop");
    expect(b!.kind).toBe("stop");
    expect(c).toEqual({ id: "c", from: "1", kind: "text", body: "Hola, ¿quién es?" });
  });

  it("lee la lista, los botones del paciente, la ubicación y «Ya no avisarme»", () => {
    const [pick, sub, near, loc, off] = parseWebhook(
      hook(
        {
          id: "p",
          from: "1",
          type: "interactive",
          interactive: { type: "list_reply", list_reply: { id: "med:7" } },
        },
        {
          id: "s",
          from: "1",
          type: "interactive",
          interactive: { button_reply: { id: "alert:7" } },
        },
        {
          id: "n",
          from: "1",
          type: "interactive",
          interactive: { button_reply: { id: "near:7" } },
        },
        { id: "l", from: "1", type: "location", location: { latitude: 9.01, longitude: -79.5 } },
        { id: "o", from: "1", type: "button", button: { payload: "off:clx123abc" } },
      ),
    );
    expect(pick).toMatchObject({ kind: "pick", medicationId: 7 });
    expect(sub).toMatchObject({ kind: "subscribe", medicationId: 7 });
    expect(near).toMatchObject({ kind: "near", medicationId: 7 });
    expect(loc).toMatchObject({ kind: "location", lat: 9.01, lng: -79.5 });
    expect(off).toMatchObject({ kind: "alertOff", alertId: "clx123abc" });
  });

  it("ignora estados de entrega, botones desconocidos y cuerpos raros", () => {
    expect(
      parseWebhook({ entry: [{ changes: [{ value: { statuses: [{ id: "x" }] } }] }] }),
    ).toEqual([]);
    expect(
      parseWebhook(
        hook({
          id: "m3",
          from: "1",
          type: "interactive",
          interactive: { button_reply: { id: "st:abc:MAYBE" } },
        }),
      ),
    ).toEqual([{ id: "m3", from: "1", kind: "other" }]);
    expect(parseWebhook(hook({ id: "m4", from: "1", type: "location", location: {} }))).toEqual([
      { id: "m4", from: "1", kind: "other" },
    ]);
    expect(parseWebhook(null)).toEqual([]);
    expect(parseWebhook("hola")).toEqual([]);
  });
});

describe("mensajes", () => {
  it("la invitación lleva el nombre de la sucursal y un payload por botón", () => {
    const m = inviteMessage("50766394993", "myfarma_existencia", "Arrocha Los Pueblos");
    expect(m.template.components[0]).toEqual({
      type: "body",
      parameters: [{ type: "text", text: "Arrocha Los Pueblos" }],
    });
    expect(m.template.components.slice(1).map((c) => c.parameters?.[0])).toEqual([
      { type: "payload", payload: "SI" },
      { type: "payload", payload: "LUEGO" },
      { type: "payload", payload: "BAJA" },
    ]);
  });

  it("la pregunta tiene tres botones de 20 caracteres o menos", () => {
    const m = stockQuestion("1", { id: 4, label: "Metotrexato 2.5 mg" }, { n: 1, total: 6 });
    const buttons = m.interactive.action.buttons;
    expect(buttons.map((b) => b.reply.id)).toEqual(["st:4:AVAILABLE", "st:4:LOW", "st:4:OUT"]);
    expect(buttons.every((b) => b.reply.title.length <= 20)).toBe(true);
  });
});

describe("pacientes", () => {
  it("saca saludos y muletillas de lo que busca", () => {
    expect(searchTerms("Hola, busco metotrexato por favor")).toBe("metotrexato");
    expect(searchTerms("¿Dónde consigo Insulina Glargina?")).toBe("insulina glargina");
    expect(searchTerms("losartán 50 mg")).toBe("losartan 50 mg");
    expect(searchTerms("Buenas tardes")).toBe("");
    expect(searchTerms("👋")).toBe("");
  });

  it("la respuesta dice dónde hay, del más cercano, con el enlace", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    const text = availabilityText(
      { label: "Metotrexato 2.5 mg (tabletas)", url: "https://myfarma.net/m/metotrexato" },
      [
        {
          label: "Arrocha Los Pueblos",
          status: "AVAILABLE",
          confirmedAt: new Date(now - 3 * 3_600_000),
          meters: 2100,
        },
        {
          label: "Metro El Dorado",
          status: "LOW",
          confirmedAt: new Date(now - 2 * 86_400_000),
          meters: 5400,
        },
      ],
      4,
      now,
    );
    expect(text).toContain("Hay reportes en 4 farmacias");
    expect(text).toContain("✅ Arrocha Los Pueblos · a 2.1 km · hace 3 h");
    expect(text).toContain("🟡 Metro El Dorado · quedan pocas · a 5.4 km · hace 2 días");
    expect(text).toContain("…y 2 más.");
    expect(text).toContain("https://myfarma.net/m/metotrexato");
  });

  it("sin reportes invita a pedir el aviso", () => {
    expect(availabilityText({ label: "X", url: "u" }, [], 0, Date.now())).toContain(
      "Avísame cuando haya",
    );
  });

  it("lista y botones respetan los límites de WhatsApp", () => {
    const meds = Array.from({ length: 12 }, (_, i) => ({
      id: i,
      activeIngredient: "Insulina glargina",
      strength: "100 UI/ml",
      form: "Solución inyectable en pluma precargada desechable de un solo uso",
    }));
    const rows = pickList("1", meds).interactive.action.sections[0]!.rows;
    expect(rows).toHaveLength(10);
    expect(rows.every((r) => r.title.length <= 24 && r.description.length <= 72)).toBe(true);
    expect(buttonsMessage("1", "hola", [])).toMatchObject({ type: "text" });
  });

  it("el aviso de alerta va sin saltos de línea y con el id en el botón", () => {
    const m = alertMessage("1", "myfarma_alerta", {
      medName: "Metotrexato",
      branchLabel: "Arrocha\nLos Pueblos",
      detail: "Hay",
      url: "https://myfarma.net/m/x/y",
      alertId: "clx1",
    });
    expect(m.template.components[0]!.parameters![1]).toEqual({
      type: "text",
      text: "Arrocha Los Pueblos",
    });
    expect(m.template.components[1]!.parameters![0]).toEqual({
      type: "payload",
      payload: "off:clx1",
    });
  });
});

describe("failedStatuses", () => {
  it("solo los envíos fallidos, con el código de Meta y sin el número completo", () => {
    const body = {
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { status: "delivered", recipient_id: "50760000001" },
                  {
                    status: "failed",
                    recipient_id: "50760000001",
                    errors: [{ code: 131042, title: "Business eligibility payment issue" }],
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    expect(failedStatuses(body)).toEqual([
      { to: "…0001", code: 131042, title: "Business eligibility payment issue" },
    ]);
    expect(failedStatuses(null)).toEqual([]);
  });
});
