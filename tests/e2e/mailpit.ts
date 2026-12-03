import { expect, type Page } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

/** IDs de los correos que ya recibió `email` (el más nuevo primero). */
async function messageIds(email: string): Promise<string[]> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
  const { messages } = (await res.json()) as { messages: { ID: string }[] | null };
  return (messages ?? []).map((m) => m.ID);
}

/**
 * Espera el correo del enlace mágico en Mailpit y devuelve el enlace. `seen` son los correos
 * que ya estaban antes de pedirlo: un correo que se repite (el del admin) tiene enlaces viejos
 * ya usados, y si el nuevo tarda no hay que tomar uno de esos.
 */
export async function magicLink(email: string, seen: string[] = []): Promise<string> {
  let link = "";
  await expect
    .poll(
      async () => {
        const id = (await messageIds(email)).find((m) => !seen.includes(m));
        if (!id) return "";
        const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
          Text: string;
        };
        link = msg.Text.match(/https?:\/\/\S+\/api\/auth\/callback\/nodemailer\S+/)?.[0] ?? "";
        return link;
      },
      { timeout: 15_000, message: `no llegó el correo a ${email}` },
    )
    .not.toBe("");
  return link;
}

/** Entra con un correo nuevo desde /entrar y vuelve a `next`. */
export async function signInByEmail(page: Page, email: string, next = "/") {
  await page.goto(`/entrar?next=${encodeURIComponent(next)}`);
  const seen = await messageIds(email);
  await page.getByLabel("Con tu correo").fill(email);
  await page.getByRole("button", { name: "Enviarme el enlace" }).click();
  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible();
  await page.goto(await magicLink(email, seen));
  await page.waitForURL((url) => url.pathname + url.search === next || url.pathname === next);
}
