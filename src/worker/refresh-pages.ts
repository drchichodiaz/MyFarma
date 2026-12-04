import { env } from "@/lib/env";

/**
 * Pide a la app que refresque resultados y portada de los medicamentos que cambiaron
 * (POST /api/internal/revalidate por la red interna). Si falla, las páginas se actualizan
 * solas cuando vence su caché.
 */
export async function refreshPages(medicationIds: number[]) {
  if (!env.INTERNAL_SECRET || !medicationIds.length) return;
  const tags = [
    ...new Set(medicationIds.map((id) => `availability:${id}`)),
    "availability:overview",
    "reports",
  ];
  try {
    await fetch(`${env.APP_INTERNAL_URL}/api/internal/revalidate`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-secret": env.INTERNAL_SECRET },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch (error) {
    console.warn("No se pudo avisar a la app:", error);
  }
}
