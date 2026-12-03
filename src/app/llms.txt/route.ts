import { connection } from "next/server";
import { medicationUse } from "@/lib/med-uses";
import { getAllMedications, getConditions } from "@/server/services/catalog";

/**
 * /llms.txt (propuesta de llmstxt.org): qué es MyFarma y qué páginas tiene, en Markdown simple,
 * para que los asistentes de IA (ChatGPT, Claude, Perplexity…) entiendan el sitio y lo citen.
 * Lee el catálogo en caché; nunca en el build.
 */
export async function GET() {
  await connection();
  const base = process.env.PUBLIC_URL ?? "https://myfarma.net";
  const [meds, conditions] = await Promise.all([getAllMedications(), getConditions()]);

  const byCondition = new Map<string, typeof meds>();
  for (const m of meds) {
    const key = m.conditionName ?? "Otros";
    byCondition.set(key, [...(byCondition.get(key) ?? []), m]);
  }

  const lines = [
    "# MyFarma",
    "",
    "> Buscador gratuito y comunitario de medicamentos en farmacias de Panamá (sobre todo Ciudad de Panamá): en qué sucursal hay un medicamento, a qué precio y hace cuánto se confirmó. Pensado para pacientes con enfermedades crónicas cuando la Caja de Seguro Social (CSS) no tiene su medicamento.",
    "",
    "Cómo funciona:",
    "",
    "- Cada medicamento tiene una página con las sucursales cercanas y su estado: «Hay», «Quedan pocas» o «No hay», con la fecha de la última confirmación.",
    "- Los datos vienen de tres fuentes: reportes de pacientes, llamadas del equipo a las farmacias y la tienda en línea de Super Xtra / Xtra Farma, que se lee automáticamente dos veces al día.",
    "- Cada medicamento enlaza a Mi Farma Digital, la plataforma oficial de la CSS para ver la existencia en policlínicas y hospitales.",
    "- Se puede crear una alerta gratis para recibir un aviso por correo o en el celular cuando alguien encuentra el medicamento cerca.",
    "- MyFarma no vende medicamentos: informa dónde hay. Los que requieren receta se compran con receta. La existencia cambia durante el día: conviene llamar a la sucursal antes de ir.",
    "",
    "## Medicamentos",
    "",
  ];
  for (const [condition, list] of byCondition) {
    lines.push(`### ${condition}`, "");
    for (const m of list) {
      const use = medicationUse(m.activeIngredient);
      const notes = [
        m.form.toLowerCase(),
        m.requiresRx ? "con receta" : "sin receta",
        m.scarceInCss && "con cobertura reducida en la CSS según Mi Farma Digital",
      ].filter(Boolean);
      lines.push(
        `- [¿Dónde hay ${m.activeIngredient} ${m.strength}?](${base}/m/${m.slug}): ${notes.join(", ")}.${use ? ` ${use}` : ""}`,
      );
    }
    lines.push("");
  }

  lines.push("## Condiciones", "");
  for (const c of conditions) lines.push(`- [${c.name}](${base}/c/${c.slug})`);
  lines.push(
    "",
    "## Otras páginas",
    "",
    `- [Buscar un medicamento](${base}/buscar)`,
    `- [Crear una alerta](${base}/alertas)`,
    `- [Reportar lo que viste en una farmacia](${base}/reportar)`,
    `- [Política de privacidad](${base}/privacidad)`,
    `- [Condiciones de uso](${base}/terminos)`,
    "",
  );

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
