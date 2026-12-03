import { expect, test } from "@playwright/test";
import { signInByEmail } from "./mailpit";

/**
 * Puntos de sucursales: el admin pega coordenadas nuevas → se guardan como revisadas →
 * "Cómo llegar" de la ficha pública usa el punto nuevo. Al final deja el punto como estaba.
 */
const CHAIN = "Botica del Istmo";
const BRANCH = "Los Pueblos";
// Dos puntos cerca de la sucursal de ejemplo: se usa el que no sea el actual.
const TARGETS = [
  { text: "9.035512, -79.465123", href: /query=9\.035512%2C-79\.465123/ },
  { text: "9.035601, -79.465222", href: /query=9\.035601%2C-79\.465222/ },
];

test("corregir el punto de una sucursal", async ({ page }) => {
  test.setTimeout(120_000);

  const editBranch = async () => {
    await page.goto("/admin/sucursales");
    await page
      .getByRole("navigation", { name: "Cadenas" })
      .getByRole("link", { name: CHAIN })
      .click();
    await page.getByRole("link", { name: BRANCH, exact: true }).click();
    await expect(page.getByRole("heading", { name: BRANCH })).toBeVisible();
  };

  // Guardar redirige a la siguiente sucursal sin revisar (o a la misma con &listo=1).
  const save = async () => {
    const url = page.url();
    await page.getByRole("button", { name: "Guardar punto y seguir" }).click();
    await expect(page).not.toHaveURL(url);
  };

  await signInByEmail(page, "e2e-admin@myfarma.local", "/admin/sucursales");
  await editBranch();

  const coords = page.getByLabel("Coordenadas");
  const before = await coords.inputValue();
  const target = TARGETS.find((t) => t.text !== before)!;
  await coords.fill("40.7, -74.0");
  await expect(page.getByText(/dentro de Panamá/)).toBeVisible();
  await expect(page.getByRole("button", { name: /seguir/ })).toBeDisabled();
  await coords.fill(target.text);
  await expect(page.getByText(/Lo moviste \d+ m/)).toBeVisible();
  await save();

  // Quedó revisada y con el punto nuevo.
  await editBranch();
  await expect(page.getByText("Revisada", { exact: true })).toBeVisible();
  await expect(coords).toHaveValue(target.text);

  // La ficha pública ya lo usa.
  const branchPage = await page.context().newPage();
  await branchPage.goto("/m/levotiroxina-100-mcg-tabletas/bi-los-pueblos");
  await expect(branchPage.getByRole("link", { name: /Cómo llegar/ })).toHaveAttribute(
    "href",
    target.href,
  );
  await branchPage.close();

  // Se deja como estaba (sigue revisada).
  await coords.fill(before);
  await save();
});
