import { describe, expect, it } from "vitest";
import {
  INVITE,
  formatWhatsapp,
  inviteMessage,
  panamaWhatsapp,
  parseWebhook,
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

  it("«BAJA» o «no me escriban más» es darse de baja; otro texto no", () => {
    const [a, b, c] = parseWebhook(
      hook(
        { id: "a", from: "1", type: "text", text: { body: "BAJA" } },
        { id: "b", from: "1", type: "text", text: { body: "Por favor no me escriban más" } },
        { id: "c", from: "1", type: "text", text: { body: "Hola, ¿quién es?" } },
      ),
    );
    expect(a!.kind).toBe("stop");
    expect(b!.kind).toBe("stop");
    expect(c!.kind).toBe("other");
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
