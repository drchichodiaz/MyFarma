/**
 * Descubre qué productos de la tienda en línea de Super Xtra corresponden a cada medicamento del
 * catálogo. Imprime los candidatos para revisarlos a mano y copiarlos a src/worker/xtra/skus.ts.
 *
 *   pnpm xtra:discover
 *
 * Una búsqueda por término, una por segundo (la API de catálogo es pública).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import { searchProducts } from "../src/worker/xtra/client";

type MedRow = { slug: string; active_ingredient: string; strength: string; aliases: string };

const meds = parse(
  readFileSync(
    join(import.meta.dirname, "..", "prisma", "seed", "data", "medications.csv"),
    "utf8",
  ),
  { columns: true, skip_empty_lines: true, trim: true },
) as MedRow[];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

async function main() {
  for (const m of meds) {
    const terms = [m.active_ingredient, ...m.aliases.split("|")]
      .map((t) => plain(t).trim())
      .filter(Boolean);
    const number = m.strength.match(/[\d.]+/)?.[0] ?? "";
    const seen = new Map<string, { name: string; category: string }>();
    for (const term of new Set(terms.map((t) => t.split(" ")[0]!))) {
      for (const p of await searchProducts(term)) {
        if (!/medicamento|farmacia/i.test(p.category)) continue;
        seen.set(p.sku, { name: p.name, category: p.category });
      }
      await sleep(1000);
    }
    console.log(`\n## ${m.slug} (${m.active_ingredient} ${m.strength})`);
    if (!seen.size) console.log("   (sin productos en Xtra)");
    for (const [sku, p] of seen) {
      const strengthHit = number && plain(p.name).includes(number) ? "✓" : " ";
      console.log(`   ${strengthHit} ${sku.padEnd(9)} ${p.name}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
