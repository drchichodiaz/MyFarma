/**
 * Cliente de la tienda en línea de Super Xtra (plataforma VTEX), solo con las APIs públicas que usa
 * su propia web: catálogo, puntos de retiro (sus sucursales) y simulación de compra (existencia por
 * sucursal). Sin dependencias de Next: lo usa el worker.
 *
 * Buen vecino: se identifica como MyFarma, una petición a la vez y con pausa entre peticiones
 * (lo maneja quien llama), y nunca crea carritos ni pedidos.
 */
const BASE = "https://www.superxtra.com";
const HEADERS = {
  // Solo ASCII: un acento en una cabecera HTTP hace que el servidor responda 400.
  "User-Agent": "MyFarma/1.0 (+https://myfarma.net; buscador de medicamentos en Panama)",
  Accept: "application/json",
};
/** Cualquier punto de la ciudad sirve: la API devuelve todas las sucursales ordenadas por cercanía. */
const CITY_CENTER = "-79.52;8.99";

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { ...HEADERS, ...init?.headers },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Xtra ${res.status} en ${path.split("?")[0]}`);
  return (await res.json()) as T;
}

export type XtraProduct = { sku: string; name: string; category: string };

/** Búsqueda en el catálogo (hasta 50 productos). */
export async function searchProducts(term: string): Promise<XtraProduct[]> {
  type Raw = { productName: string; categories?: string[]; items: { itemId: string }[] };
  const rows = await getJson<Raw[]>(
    `/api/catalog_system/pub/products/search?ft=${encodeURIComponent(term)}&_from=0&_to=49`,
  );
  return rows.flatMap((p) =>
    p.items.map((it) => ({
      sku: it.itemId,
      name: p.productName,
      category: p.categories?.[0] ?? "",
    })),
  );
}

export type XtraStore = { seller: string; name: string; lat: number; lng: number };

/** Sucursales de Xtra (puntos de retiro): vendedor, nombre y coordenadas. */
export async function listStores(): Promise<XtraStore[]> {
  type Raw = {
    items: {
      pickupPoint: {
        id: string;
        friendlyName: string;
        address: { geoCoordinates: [number, number] };
      };
    }[];
  };
  const data = await getJson<Raw>(
    `/api/checkout/pub/pickup-points?geoCoordinates=${CITY_CENTER}&page=1&pageSize=50`,
  );
  return data.items.map(({ pickupPoint: p }) => ({
    // "superxtrapanamat402_T402" → vendedor "superxtrapanamat402"
    seller: p.id.split("_")[0]!,
    name: p.friendlyName.trim(),
    lng: p.address.geoCoordinates[0],
    lat: p.address.geoCoordinates[1],
  }));
}

/**
 * "unknown": la tienda no vende ese producto en línea (responde sin precio). No es lo mismo que
 * "out" (lo vende, con precio, pero no tiene existencia).
 */
export type SkuStock = {
  sku: string;
  state: "available" | "out" | "unknown";
  priceCents: number | null;
};

/**
 * Existencia de varios productos en una sucursal, en una sola petición: la "simulación" de compra
 * que hace la web de Xtra al elegir tienda. No crea carrito ni pedido.
 */
export async function stockAtStore(seller: string, skus: string[]): Promise<SkuStock[]> {
  type Raw = { items?: { id: string; availability: string; sellingPrice?: number }[] };
  const data = await getJson<Raw>(`/api/checkout/pub/orderForms/simulation?sc=1`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: skus.map((id) => ({ id, quantity: 1, seller })),
      country: "PAN",
    }),
  });
  return (data.items ?? []).map((it) => {
    const priced = typeof it.sellingPrice === "number" && it.sellingPrice > 0;
    const state = !priced ? "unknown" : it.availability === "available" ? "available" : "out";
    return { sku: it.id, state, priceCents: priced ? it.sellingPrice! : null };
  });
}
