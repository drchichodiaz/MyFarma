import { expect, test } from "@playwright/test";
import { signInByEmail } from "./mailpit";

/**
 * Lista de llamadas: el admin abre la sucursal que toca, marca varios medicamentos con precio →
 * se guarda y la lista pasa a la siguiente → la sucursal muestra lo cargado. «No contestó» la
 * manda al final sin crear reportes.
 */
test("lista de llamadas: guardar una sucursal y saltar otra", async ({ page }) => {
  test.setTimeout(120_000);

  await signInByEmail(page, "e2e-admin@myfarma.local", "/admin/llamadas");
  await expect(page.getByRole("heading", { name: "Llamadas de hoy" })).toBeVisible();

  // La primera de la lista es la que está abierta.
  const first = page.locator("ol > li a").first();
  const href = (await first.getAttribute("href"))!;
  await expect(first).toHaveAttribute("aria-current", "true");

  const metotrexato = page.getByRole("radiogroup", { name: /^Estado de Metotrexato 2\.5 mg/ });
  await metotrexato.getByRole("radio", { name: "Hay", exact: true }).click();
  await page.getByLabel(/Precio de Metotrexato/).fill("9.75");
  await page
    .getByRole("radiogroup", { name: /^Estado de Leflunomida 20 mg/ })
    .getByRole("radio", { name: "No hay", exact: true })
    .click();
  await expect(page.getByText("2 por guardar: 1 Hay · 1 No hay")).toBeVisible();
  await page.getByRole("button", { name: "Guardar y seguir" }).click();

  await expect(page.getByRole("status")).toContainText("Guardados 2 reportes");
  await expect(page.locator("ol > li a").first()).not.toHaveAttribute("href", href);

  // La sucursal llamada ya muestra lo cargado.
  await page.goto(href);
  const row = page.locator("li", { has: metotrexato });
  await expect(row.getByText("Hay", { exact: true }).first()).toBeVisible();
  await expect(row.getByText(/B\/\. 9\.75/)).toBeVisible();
  await expect(page.getByText(/Última llamada justo ahora/)).toBeVisible();

  // «No contestó» manda la siguiente al final.
  await page.goto("/admin/llamadas");
  const next = (await page.locator("ol > li a").first().getAttribute("href"))!;
  await page.getByRole("button", { name: "No contestó" }).click();
  await expect(page.getByRole("status")).toContainText("Quedó para más tarde");
  await expect(page.locator("ol > li a").first()).not.toHaveAttribute("href", next);
});
