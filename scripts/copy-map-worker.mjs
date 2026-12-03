// MapLibre carga su worker por URL relativa a su propio módulo, que el bundler de Next cambia de
// lugar. Se copia a public/map/ y el mapa lo pide ahí (ver src/components/map/maplibre.ts).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/package.json"));
mkdirSync("public/map", { recursive: true });
copyFileSync(join(dist, "dist/maplibre-gl-worker.mjs"), "public/map/maplibre-gl-worker.mjs");
