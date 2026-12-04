import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { normalize } from "@/lib/text";
import { db } from "@/server/db";

export type SearchHit = {
  id: number;
  slug: string;
  activeIngredient: string;
  strength: string;
  form: string;
  scarceInCss: boolean;
  conditionName: string | null;
};

/**
 * Búsqueda difusa: cada palabra debe aparecer o parecerse (pg_trgm word_similarity ≥ 0.35).
 * Tolera errores de tipeo ("metrotexato") y encuentra por marca ("lantus") o condición ("artritis").
 * Sin Next: la usan la web (src/server/services/catalog.ts) y el bot de WhatsApp (worker).
 */
export async function searchMedications(query: string, limit = 8): Promise<SearchHit[]> {
  const tokens = normalize(query)
    .split(" ")
    .filter((t) => t.length >= 2)
    .slice(0, 4);
  if (tokens.length === 0) return [];

  const match = Prisma.join(
    tokens.map(
      (t) =>
        Prisma.sql`(m.search_text LIKE ${"%" + t + "%"} OR word_similarity(${t}, m.search_text) >= 0.35)`,
    ),
    " AND ",
  );
  const score = Prisma.join(
    tokens.map(
      (t) =>
        Prisma.sql`(word_similarity(${t}, m.search_text) + CASE WHEN m.search_text LIKE ${t + "%"} THEN 0.5 ELSE 0 END)`,
    ),
    " + ",
  );

  return db.$queryRaw<SearchHit[]>`
    SELECT m.id, m.slug, m.active_ingredient AS "activeIngredient", m.strength, m.form,
           m.scarce_in_css AS "scarceInCss",
           (SELECT c.name FROM medication_conditions mc JOIN conditions c ON c.id = mc.condition_id
             WHERE mc.medication_id = m.id ORDER BY c.sort LIMIT 1) AS "conditionName"
    FROM medications m
    WHERE ${match}
    ORDER BY ${score} DESC, m.scarce_in_css DESC, m.active_ingredient
    LIMIT ${limit}`;
}
