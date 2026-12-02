/**
 * Corre una vez la sincronización con la tienda en línea de Super Xtra (la misma que hace el worker).
 *
 *   pnpm xtra:sync          → lee existencia y escribe reportes, disponibilidad y alertas
 *   pnpm xtra:sync --dry    → solo muestra lo que leería y escribiría
 */
import { db } from "@/server/db";
import { syncXtra } from "@/worker/xtra/sync";

async function main() {
  const dry = process.argv.includes("--dry");
  const summary = await syncXtra({ dry });
  console.log(`\n${dry ? "[--dry] " : ""}Resumen:`, summary);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
    // La cola de alertas (ioredis) deja la conexión abierta: salir explícitamente.
    process.exit();
  });
