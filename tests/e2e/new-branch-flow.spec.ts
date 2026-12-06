import { expect, test } from "@playwright/test";
import { signInByEmail } from "./mailpit";

/**
 * Agregar farmacia en una visita: el admin usa el GPS (simulado junto a la sucursal de ejemplo
 * Botica del Istmo · Los Pueblos) → el formulario avisa que hay otra a menos de 100 m → la
 * confirma como distinta → queda en /admin/llamadas y con su cadena en /admin/sucursales.
 * Sin teléfono ni WhatsApp, para no meterse en la cola de llamadas de los otros tests.
 */
test.use({
  geolocation: { latitude: 9.03525, longitude: -79.46545, accuracy: 8 },
  permissions: ["geolocation"],
});

test("agregar una farmacia independiente con el GPS", async ({ page }) => {
  test.setTimeout(120_000);
  const name = `Farmacia E2E ${Date.now().toString(36)}`;

  await signInByEmail(page, "e2e-admin@myfarma.local", "/admin/farmacias/nueva");
  await expect(page.getByRole("heading", { name: "Agregar farmacia" })).toBeVisible();

  // Sin ubicación no se puede guardar; un enlace sin punto se explica.
  await expect(page.getByRole("button", { name: "Guardar", exact: true })).toBeDisabled();
  await page.getByLabel("Enlace de Google Maps").fill("Farmacia San José");
  await page.getByRole("button", { name: "Usar", exact: true }).click();
  await expect(page.getByText("Ese enlace no trae el punto")).toBeVisible();

  await page.getByLabel("Nombre de la farmacia").fill(name);
  await page.getByLabel("Barrio").fill("Los Pueblos");
  await page.getByRole("button", { name: "Usar mi ubicación" }).click();
  await expect(page.getByText("9.03525, -79.46545 · ±8 m")).toBeVisible();
  await page.getByLabel("Dirección").fill("Centro comercial Los Pueblos, local 20");
  await page.getByLabel("Horario").fill("Lun–Sáb 8:00–20:00");

  // WhatsApp semanal sin número: se explica y no se guarda nada.
  await page.getByLabel(/Aceptó el WhatsApp semanal/).check();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Para el mensaje semanal falta el WhatsApp.")).toBeVisible();
  await page.getByLabel(/Aceptó el WhatsApp semanal/).uncheck();

  // La sucursal de ejemplo está a menos de 100 m: avisa y pide confirmar.
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Ya hay una farmacia a menos de 100 m")).toBeVisible();
  await expect(page.getByRole("link", { name: /Botica del Istmo · Los Pueblos/ })).toBeVisible();
  // Lo escrito sigue ahí.
  await expect(page.getByLabel("Nombre de la farmacia")).toHaveValue(name);
  await page.getByRole("button", { name: "Es otra, guardar" }).click();

  await expect(page).toHaveURL(/\/admin\/llamadas\?sucursal=\d+&nueva=1/);
  await expect(page.getByRole("status").first()).toContainText("Farmacia agregada");
  await expect(page.getByRole("heading", { name: "Los Pueblos" })).toBeVisible();
  await expect(page.locator(".eyebrow", { hasText: name })).toBeVisible();

  // Su cadena ya aparece en Sucursales, con el punto revisado.
  await page.goto("/admin/sucursales");
  await page.getByRole("navigation", { name: "Cadenas" }).getByRole("link", { name }).click();
  await expect(page.getByText("Revisada", { exact: true })).toBeVisible();
});
