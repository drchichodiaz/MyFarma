/**
 * Nombre que se muestra en público: nombre + inicial del apellido ("Mariela G.").
 * Nunca el correo ni el apellido completo. Sin nombre, "Paciente".
 */
export function publicName(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length || words[0]!.includes("@")) return "Paciente";
  const first = capitalize(words[0]!);
  if (words.length === 1) return first;
  const initial = words
    .at(-1)!
    .replace(/[^\p{L}]/gu, "")
    .charAt(0);
  return initial ? `${first} ${initial.toUpperCase()}.` : first;
}

function capitalize(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Quién aparece como autor de un reporte: los cargados por llamada salen a nombre de MyFarma y los
 * que publica la tienda en línea de la cadena o que responde la farmacia por WhatsApp, como tales (nunca con el nombre de una persona).
 */
export const CALL_REPORTER = "MyFarma (llamada)";
export const SITE_REPORTER = "Tienda en línea de la cadena";
export const PHARMACY_REPORTER = "La farmacia (WhatsApp)";
export type ReportSource = "USER" | "CALL" | "SITE" | "PHARMACY";
export function reporterName(name: string | null | undefined, source: ReportSource) {
  if (source === "CALL") return CALL_REPORTER;
  if (source === "SITE") return SITE_REPORTER;
  if (source === "PHARMACY") return PHARMACY_REPORTER;
  return publicName(name);
}
