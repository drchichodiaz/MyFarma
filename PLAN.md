# MyFarma — Plan de la Opción A (MVP real)

> Buscador comunitario de medicamentos escasos en Panamá: quién tiene, a qué precio y cuándo se confirmó.
> El prototipo visual aprobado está en [`prototype/index.html`](prototype/index.html). Es la referencia de diseño.

## Decisiones tomadas

| Tema         | Decisión                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Hosting      | Droplet de DigitalOcean con Docker Compose (Next.js + Postgres/PostGIS + Caddy), igual que ShedulerApp                                     |
| Arquitectura | Next.js fullstack (App Router + Route Handlers). La lógica vive en `src/server/services`, para que el bot de WhatsApp la reutilice después |
| Login        | Auth.js: Google + enlace mágico por correo. Buscar no requiere cuenta; reportar y crear alertas sí                                         |
| Lenguaje     | TypeScript estricto                                                                                                                        |
| Estilos      | Tailwind con los tokens del prototipo (lima, azul marino, verde bosque, pasteles)                                                          |

## Stack

| Capa                | Tecnología                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Framework           | Next.js (App Router, versión estable más reciente) + React Server Components                                         |
| Estilos             | Tailwind CSS; fuentes Archivo, Plus Jakarta Sans y JetBrains Mono vía `next/font`                                    |
| DB                  | PostgreSQL + PostGIS (imagen `postgis/postgis`)                                                                      |
| ORM                 | Prisma (columnas geográficas con `Unsupported("geography(Point,4326)")` y consultas espaciales con `$queryRaw`)      |
| Auth                | Auth.js (NextAuth) + Prisma Adapter. Proveedores: Google y Email (nodemailer, mismo SMTP de ShedulerApp)             |
| Mapa                | MapLibre + mapa propio de Panamá en PMTiles (Protomaps), servido por Caddy en `/tiles`                               |
| Validación          | Zod (entradas de API y formularios)                                                                                  |
| Fotos               | Cloudflare R2 (subida directa con URL firmada) + `sharp` en el worker para quitar EXIF y generar variantes AVIF/WebP |
| CDN / borde         | Cloudflare en modo proxy delante del droplet: caché de estáticos, Brotli, HTTP/3, WAF                                |
| Caché y límites     | Redis (caché de disponibilidad y autocompletado, límites de uso)                                                     |
| Cola de trabajos    | BullMQ sobre Redis, con un contenedor `worker` que usa el mismo código (`src/server/services`)                       |
| Correo              | nodemailer + plantillas React Email (se envían desde la cola)                                                        |
| Push                | Web Push (PWA) con claves VAPID (se envía desde la cola)                                                             |
| Datos en el cliente | TanStack Query (deduplicación y caché) y TanStack Virtual (listas largas)                                            |
| Observabilidad      | OpenTelemetry (`instrumentation.ts`) → Sentry: trazas, peticiones lentas y errores                                   |
| Tests               | Vitest (servicios), Playwright (flujos clave), Lighthouse CI (presupuesto de rendimiento)                            |
| Calidad             | ESLint, Prettier, `tsc --noEmit`, `knip` (dependencias sin usar), límite de peso del bundle, GitHub Actions          |
| Analítica           | Umami self-hosted (sin cookies) + Web Vitals de usuarios reales                                                      |

## Estructura del repo

```
MyFarma/
├── prototype/                 # prototipo HTML aprobado (referencia visual)
├── src/
│   ├── app/
│   │   ├── (public)/          # inicio, /buscar, /m/[slug] (resultados), /sucursal/[id]
│   │   ├── (auth)/            # /reportar, /alertas, /cuenta
│   │   ├── admin/             # moderación (rol ADMIN)
│   │   └── api/               # route handlers: /api/search, /api/reports, /api/alerts, /api/auth/[...]
│   ├── components/            # UI: MedCard, BranchCard, StatusPill, MapView, Radar, BlisterHero…
│   ├── server/
│   │   ├── db.ts              # cliente Prisma
│   │   ├── services/          # search, reports, availability, alerts, notifications (reutilizable por el bot)
│   │   └── geo.ts             # helpers PostGIS (ST_DWithin, ST_Distance)
│   └── lib/                   # utils, zod schemas, formato B/., fechas relativas
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed/                  # medicamentos, condiciones, cadenas y sucursales (CSV)
├── docker-compose.yml         # dev: postgis + mailpit
├── docker-compose.prod.yml    # prod: app + postgis + caddy + umami
├── Caddyfile
└── deploy.sh
```

## Modelo de datos (borrador)

```prisma
enum StockStatus { AVAILABLE  LOW  OUT }          // Hay / Quedan pocas / No hay
enum Role        { USER  ADMIN }
enum Channel     { EMAIL  PUSH  WHATSAPP }

model Condition   { id, slug, name, colorToken, medications MedicationCondition[] }

model Medication {
  id, slug
  activeIngredient   // "Metotrexato"
  strength           // "2.5 mg"
  form               // "Tabletas"
  pack               // "Caja x 50"
  requiresRx  Boolean
  scarceInCss Boolean   // marcado por admin
  aliases     String[]  // marcas comerciales y errores de tipeo comunes, para la búsqueda
}

model Chain   { id, name, website, colorToken }
model Branch  {
  id, chainId, name, address, phone, hours Json
  location   Unsupported("geography(Point,4326)")   // índice GIST
  verified   Boolean
}

model Report {
  id, userId, medicationId, branchId
  status     StockStatus
  priceCents Int?          // B/. en centavos
  photoKey   String?
  createdAt
  hidden     Boolean       // moderación
}

model Confirmation { id, reportId, userId, agrees Boolean, createdAt }   // "Sí había / No había"

// Estado actual por (sucursal, medicamento). Se recalcula en cada reporte.
model Availability {
  branchId, medicationId  @@id([branchId, medicationId])
  status, priceCents, confirmedAt, confirmations Int, lastReportId
}

model Alert {
  id, userId, medicationId
  center    Unsupported("geography(Point,4326)")
  radiusKm  Float
  channels  Channel[]
  active    Boolean
  lastNotifiedAt DateTime?
}

model PushSubscription { id, userId, endpoint, keys Json }
// + modelos de Auth.js: User (con role), Account, Session, VerificationToken
```

### Reglas de disponibilidad

- El estado de una sucursal es el **último reporte**, reforzado o corregido por las confirmaciones posteriores.
- Frescura: menos de 3 h = "fresco" (punto pulsante); de 3 a 24 h = normal; de 24 a 72 h = "puede haber cambiado"; más de 72 h = vuelve a "sin datos recientes".
- Si un "Ya no hay" contradice un "Hay" reciente, gana el más nuevo y se guarda el historial completo.

### Reglas contra abuso

- Para reportar hay que iniciar sesión. Límite de N reportes por hora por usuario y no repetir la misma sucursal y medicamento en 30 min.
- Los reportes con foto ganan peso. Los admins pueden ocultar reportes y bloquear usuarios.
- Nunca se piden datos de la receta ni de la cédula. Las fotos se guardan sin EXIF.

## Flujos y API

| Flujo              | Endpoint / ruta                           | Notas                                                                                     |
| ------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------- |
| Autocompletar      | `GET /api/search?q=`                      | Busca por principio activo, alias y condición, ignorando acentos (`unaccent` + `pg_trgm`) |
| Resultados         | `/m/[slug]?lat&lng&sort`                  | Consulta en el servidor con `ST_Distance`; filtros de existencia y frescura               |
| Detalle sucursal   | `/sucursal/[id]?med=`                     | Historial de reportes y confirmaciones                                                    |
| Reportar           | `POST /api/reports`                       | Zod → crea Report → recalcula Availability → dispara alertas                              |
| Confirmar          | `POST /api/reports/:id/confirm`           | "Sí había / No había"                                                                     |
| Alertas            | `GET/POST/PATCH/DELETE /api/alerts`       | Radio de 1 a 10 km, canales                                                               |
| Disparo de alertas | servicio `alerts.onAvailabilityChanged()` | `ST_DWithin(alert.center, branch.location, radius)`; máximo 1 aviso por alerta cada 12 h  |

La ubicación del usuario se obtiene con la geolocalización del navegador, con permiso. Como alternativa, el usuario elige su corregimiento o barrio en una lista.

## Fases

| Estado | Fase                         | Entregable                                                                                                                             | Hecho cuando                                                                                       |
| ------ | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ✅     | **F0 · Base**                | Repo git, Next.js + Tailwind con tokens y fuentes, Prisma + PostGIS + Redis + Mailpit en Docker, ESLint/Prettier, CI                   | `pnpm dev` levanta la app con la DB local; `/api/health` responde con PostGIS y Redis; CI en verde |
| ✅     | **F1 · Catálogo y búsqueda** | Schema + seed, inicio, autocompletar, resultados con mapa real, ficha de sucursal (solo lectura)                                       | Busco "metotrexato" y veo las sucursales del seed ordenadas por distancia                          |
| ✅     | **Deploy temprano**          | Droplet NYC1 aprovisionado, imágenes en GHCR, Caddy + Cloudflare, pipeline push → producción                                           | https://myfarma.net en línea; cada push a `main` despliega en ~2 min                               |
| ✅     | **F2a · Cuentas y reportes** | Backups a R2, Auth.js (Google + correo), formulario de reporte, confirmaciones, recálculo de disponibilidad                            | Un usuario logueado reporta y el resultado cambia al instante para todos                           |
| ✅     | **F2b · Fotos**              | Subida directa a R2, worker BullMQ + `sharp` (sin EXIF), variantes AVIF/WebP, moderación                                               | Un reporte con foto se ve sin datos GPS y en el formato adecuado                                   |
| ✅     | **F3 · Alertas**             | CRUD de alertas con radar, correo y Web Push, PWA instalable                                                                           | Al reportar "Hay", llega un correo o push a quien tiene alerta en el radio                         |
| ✅     | **F4 · Moderación y pulido** | Panel admin, página de privacidad, SEO/OG (404 reales, abrir `robots.txt`), agrupar marcadores del mapa, estados de error, modo oscuro | Checklist de lanzamiento completa                                                                  |
| ⏭️     | **F5 · Beta y lanzamiento**  | Mapa propio (PMTiles en R2), Umami, Sentry, Lighthouse CI, sucursales reales verificadas                                               | En línea con un grupo pequeño de pacientes (tu hermana primero)                                    |
| ⏳     | **Después**                  | Bot de WhatsApp (reutiliza `server/services`), lectura de webs de farmacias, acuerdos con cadenas                                      | —                                                                                                  |

## Dónde quedamos (2026-12-03, noche)

F0 a F4 en producción. La F5 avanza; todo lo hecho está en producción (último deploy: `51dd8bb`). **Sigue la F5.**

**Situación (importa para priorizar):** el dueño tiene 1–2 h al día y no puede contar con su hermana como primera usuaria. La estrategia es **automatizar los datos**: (1) las cadenas como fuente principal (acercamiento en curso, doc de seguimiento https://claude.ai/artifact/Jf7N9CpcNdiKNiFMp3zQai), (2) el **bot de WhatsApp** en paralelo: farmacias que responden una encuesta semanal de un toque y pacientes que preguntan y piden aviso. Datos automáticos ya activos: sincronización con Super Xtra (07:00 y 15:00).

**Hecho en esta sesión (2026-12-03):** mapa propio (MapLibre + PMTiles), punto «Tú» con GPS, escasez según Mi Farma Digital, botón Compartir, lista de llamadas `/admin/llamadas`, bot de WhatsApp para farmacias y para pacientes (número +507 6003-0522, ambas plantillas aprobadas, probado de punta a punta en producción con el celular del dueño; datos de prueba borrados), botón «Pregúntanos por WhatsApp» en la portada, cada medicamento (tras las 3 primeras sucursales) y el pie.

**Orden sugerido para la próxima sesión**

1. **Ver si el bot se usa:** Umami → evento `whatsapp-bot` (`donde`), y en el log del worker las líneas `paciente: …` (qué buscan, qué no encuentran: «sin resultados para …» = medicamentos que faltan en el catálogo). Avisos pedidos: `SELECT count(*) FROM alerts WHERE whatsapp IS NOT NULL`
2. **Farmacias en el bot:** el dueño pregunta en cada llamada «¿Les puedo escribir una vez por semana por WhatsApp?» y lo marca en `/admin/llamadas`. Con las primeras que acepten: `WHATSAPP_WEEKLY=1` en `/opt/myfarma/.env` y `docker compose -f docker-compose.prod.yml up -d worker` (lunes 9:00)
3. **Cadenas:** seguir el doc de acercamiento (estado por cadena). FarmaValue: pedir los datos, NO leer su API privada
4. **Primeros usuarios:** mensaje para grupos de pacientes (artritis, diabetes, tiroides) con el enlace `https://wa.me/50760030522` y myfarma.net. El dueño solo lo pega
5. **Ideas ofrecidas, sin empezar:** «Elegir en el mapa» para la computadora (sin GPS la ubicación es mala); en la lista del bot, que la respuesta elegida no repita el nombre («Metotrexato 2.5 mg / tabletas»); textos para fundaciones y periodistas; revisar los pines en `/admin/sucursales`

**Pendiente del dueño del proyecto**

- [ ] **Solicitud a la CSS** (documento "Solicitud a la CSS: datos de abastecimiento de medicamentos", https://claude.ai/artifact/Rz456rKitMukLm9GbSRzBy): completar cédula y correo, firmar y entregarla a la Dirección General con copia a la DENIT
- [ ] Recordatorio o llamada a El Javillo (ver arriba)
- [ ] Preguntar el WhatsApp semanal en cada llamada y marcarlo en `/admin/llamadas`; con las primeras, `WHATSAPP_WEEKLY=1`
- [ ] Nombre visible «MyFarma» del número: estaba en revisión de Meta el 2026-12-03 (revisar en WhatsApp Manager)
- [ ] Difundir `https://wa.me/50760030522` en grupos de pacientes y redes
- [ ] Publicar el mensaje en grupos de pacientes (cuando esté redactado)
- [x] Volver a entrar con su Gmail para quedar como ADMIN (está en `ADMIN_EMAILS`) y probar `/admin`
- [x] Revisar `/privacidad` y `/terminos` (revisados por el dueño el 2026-11-26)
- [x] **Google Search Console:** `myfarma.net` agregado y sitemap enviado (2026-12-03)
- [ ] Google Cloud → Desarrollo de la marca: `https://myfarma.net/privacidad` y `https://myfarma.net/terminos`
- [ ] Hacer revisar `/privacidad` y `/terminos` con alguien que conozca la Ley 81 de 2019
- [ ] Llamar a las farmacias de `D:/Workspace/LeadSeeker/farmacias_ciudad_panama.xlsx` y marcar "Llamada: confirmado" = sí (opcional mientras no haya tiempo)
- [x] Correo del dominio (2026-12-03): Cloudflare Email Routing recibe `hola@myfarma.net` (y el catch-all) y lo reenvía al Gmail del dueño; Gmail responde como `hola@` por el SMTP de Resend con una API key solo de envío
- [ ] DMARC: TXT `_dmarc` = `v=DMARC1; p=none; rua=mailto:hola@myfarma.net` en Cloudflare
- [ ] Opcional: cambiar la API key de Resend por una solo de envío limitada a `myfarma.net` (la actual tiene acceso completo)

**Fuentes de existencia: qué se puede y qué no** (detalle en la checklist de abajo)

| Fuente                          | Estado                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Super Xtra / Xtra Farma         | ✅ Automática (APIs públicas de VTEX); 19 de 26 medicamentos; los escasos no están en su tienda      |
| CSS · Mi Farma Digital          | 🔗 Solo enlace en cada medicamento; datos pedidos formalmente (Blazor + Cloudflare, sin API pública) |
| FarmaValue                      | ✋ API privada y términos que protegen el contenido: pedir los datos, no leerlos                     |
| Arrocha, Metro Plus, El Javillo | ❌ Sin existencia en línea (tienda de belleza o vacía)                                               |
| Pacientes y llamadas            | `/reportar` y `/admin/carga`                                                                         |
| Farmacias por WhatsApp          | ✅ Bot listo (encuesta semanal, `source = PHARMACY`); falta que las farmacias acepten                |

**F5 · lo que falta**

- [x] Listado de farmacias de Ciudad de Panamá con Google Places (`LeadSeeker/buscar_farmacias.py`): 464, de ellas 235 de 12 cadenas
- [x] `branches.place_id` + "Cómo llegar" abre la ficha exacta de Google Maps (`src/lib/maps.ts`)
- [x] `pnpm branches:import <xlsx>`: confirmadas → `branches.csv`/`chains.csv` con `verified`, coordenadas de OSM si hay una farmacia a menos de 120 m; el seed valida todo el CSV (`src/lib/branch-import.ts`, con tests)
- [x] Carga rápida en `/admin/carga`: lo que se averigua llamando a una cadena, sucursal por sucursal, en una transacción; sale como «MyFarma (llamada)» (`reports.source = CALL`) y dispara alertas
- [x] Pin en `/admin/sucursales` para corregir coordenadas (~60 % de las sucursales no tienen punto en OSM y quedan con las de la hoja): por cadena, primero las sin revisar; se arrastra el punto, se hace clic en el mapa o se pegan las coordenadas de Google Maps; "Guardar y seguir" pasa a la siguiente. `branches.coords_checked_at` marca las revisadas y el seed ya no les pisa lat/lng con el CSV. Prueba: Playwright `branch-pins-flow`
- [ ] Revisar en producción los puntos de las sucursales (dueño, cuando tenga un rato; empezar por las cadenas con existencia automática: Super Xtra)
- [x] 227 sucursales de 12 cadenas en `branches.csv` (sin confirmar); lo de ejemplo pasó a `prisma/seed/data/demo/` y solo se carga en desarrollo y CI. En producción `SEED_DEMO=0` (fijo en el compose) borra sucursales, reportes y usuarios de ejemplo
- [x] **Existencia automática desde Super Xtra** (2026-12-02): el worker lee la tienda en línea de Xtra (APIs públicas de VTEX: catálogo, puntos de retiro y simulación por sucursal) a las 07:00 y 15:00 y al arrancar (`XTRA_SYNC=1` en el compose). 21 de sus 27 tiendas emparejadas con nuestras sucursales (≤ 400 m); 8 de los 15 medicamentos al inicio, 19 de 26 desde el 2026-12-03 (`src/worker/xtra/skus.ts`, revisado a mano con `pnpm xtra:discover`). Reportes con `source = SITE`, "Tienda en línea de la cadena"; solo escribe si cambió o tiene más de 20 h; avisa alertas al pasar a "hay". Sin precio = no se sabe; tienda sin ningún producto con existencia = sin venta en línea (no se reporta). Términos de Xtra revisados: no restringen; `robots.txt` lo permite
- [x] Catálogo ampliado con crónicos que Xtra vende en línea (2026-12-03): atorvastatina 20 y 40 mg, rosuvastatina 10 y 20 mg, irbesartán 300 mg, atenolol 100 mg, furosemida 40 mg, clopidogrel 75 mg, glimepirida 2 mg, gabapentina 300 mg y omeprazol 20 mg; condiciones nuevas Colesterol, Dolor neuropático y Gastritis. Ninguno marcado como escaso en la CSS hasta confirmarlo (el dueño decide)
- [ ] Más fuentes automáticas: FarmaValue (26 sucursales; su web tiene "inventario por sucursal", API privada sin mapear). Los escasos (metotrexato, hidroxicloroquina, leflunomida, insulina glargina, warfarina) no están en la tienda de Xtra: siguen dependiendo de llamadas o mensajes
- [x] Enlace a **Mi Farma Digital** (plataforma oficial de la CSS, existencia por policlínica) en cada medicamento: "¿Lo retiras por la CSS?" (`src/components/med/css-check.tsx`, evento Umami `css`). No se leen sus datos: es una app Blazor detrás de Cloudflare, sin API pública ("Acceso técnico" es para funcionarios)
- [ ] Solicitud formal a la CSS (Ley 6 de 2002) para reutilizar esos datos como datos abiertos: redactada el 2026-12-02 (documento "Solicitud a la CSS: datos de abastecimiento de medicamentos"); falta completar cédula y correo, firmar y entregarla
- [ ] FarmaValue: su API es privada y sus términos protegen el contenido del sitio → no se lee; pedirles los datos (clientes.pa@farmavalue.com)
- [x] Páginas para Google (2026-12-03): URL canónica en medicamento, sucursal y condición (los filtros y la ubicación no duplican páginas); JSON-LD `Drug` + `BreadcrumbList` en cada medicamento, `Pharmacy` en cada sucursal y `WebSite` en el inicio (`src/components/site/json-ld.tsx`); sección «Sobre …» con para qué se usa (`src/lib/med-uses.ts`, un test exige texto para cada principio activo del CSV), receta, presentación, otros nombres y enlaces a los otros medicamentos de la misma condición; descripción propia en cada condición. Textos médicos generales: **el dueño debe revisarlos**
- [x] `/llms.txt` (2026-12-03): qué es MyFarma, de dónde salen los datos y los medicamentos por condición con su enlace, para asistentes de IA (`src/app/llms.txt/route.ts`). Bing Webmaster Tools importado desde Search Console (2026-12-03; ChatGPT busca con el índice de Bing). Falta del dueño: revisar en Cloudflare que no estén bloqueados los bots de IA
- [x] Mapa propio para no depender de las teselas de OpenStreetMap: MapLibre + `@protomaps/basemaps` (claro/oscuro según el sistema, nombres en español, sin íconos de POI), grupos con `supercluster`, tipografías latinas en `public/map/fonts`. El archivo de Panamá vive en el servidor (`/opt/myfarma/tiles`, montado en Caddy, sin compresión porque PMTiles pide rangos); localmente en `public/tiles/` (fuera de git) o con `NEXT_PUBLIC_MAP_TILES` apuntando a un build de Protomaps
  - Regenerarlo: `pmtiles extract https://build.protomaps.com/<AAAAMMDD>.pmtiles panama-AAAA-MM.pmtiles --bbox=-83.1,7.0,-77.1,9.8 --maxzoom=15`, subirlo a `/opt/myfarma/tiles/` y cambiar `TILES_PATH` en `src/components/map/maplibre.ts` (el nombre nuevo invalida la caché de un año)
- [x] «Escaso en CSS» según Mi Farma Digital (2026-12-03): el Excel de «Exportar a Excel» de su búsqueda avanzada trae, por medicamento y a nivel nacional, inventario, días de alcance y estado. Regla: escaso si dice «Cobertura reducida», «Crítico» o «No disponible». Hoy: metotrexato 2,5 mg (1 día), clopidogrel (2), leflunomida (11), gabapentina (17), insulina glargina (18) e irbesartán (18). Ya no: hidroxicloroquina (la CSS tiene 400 mg con alta cobertura), warfarina, losartán y levotiroxina. Losartán, enalapril, atorvastatina y glimepirida no están en su lista. Se actualiza a mano (`scarce_in_css` del CSV) cada mes o dos, con un Excel nuevo
- [x] Botón «Compartir» en cada medicamento (`src/components/med/share-button.tsx`): menú del sistema en el celular; WhatsApp y copiar enlace en la computadora. Evento Umami `compartir` con `via`. Los UTM no se ven en Umami porque `data-exclude-search` (necesario: la URL puede llevar la ubicación)
- [x] Lista de llamadas `/admin/llamadas` (2026-12-03): las 10 sucursales con teléfono que hace más tiempo nadie llama (`branches.last_called_at`, nunca llamadas primero, alternando cadenas), botón para llamar, guion, los escasos primero y el resto plegado, precio por medicamento. «Guardar y seguir» crea reportes CALL y pasa a la siguiente; «No contestó» la manda al final. Progreso: llamadas en los últimos 14 días. Prueba: Playwright `branch-calls-flow`
- [x] **Agregar farmacia** `/admin/farmacias/nueva` (2026-12-05): para una visita, desde el celular. Nombre y barrio (independiente = su propia cadena; o una cadena existente), ubicación con el GPS (muestra la precisión y un mapa para arrastrar el punto) o pegando un enlace de Google Maps (también el corto de «Compartir»), dirección, teléfono, WhatsApp, horario y si aceptó el WhatsApp semanal. Avisa si hay otra sucursal a menos de 100 m. Queda verificada, con el punto revisado y al instante en el mapa (sin CSV ni deploy: vive solo en la base). «Guardar y enviar encuesta» manda la plantilla en ese momento y abre su ficha en `/admin/llamadas`: sirve de demo en el mostrador (las respuestas son reales y se publican). Reglas en `src/lib/new-branch.ts` con tests; Playwright `new-branch-flow`. **Editar datos** `/admin/farmacias/[id]/editar` (enlace en la ficha de `/admin/llamadas`, junto a «Mover el punto»): cadena, barrio, dirección, teléfono y horario; el nombre de la farmacia si es independiente; pasarla a otra cadena borra su cadena propia si queda vacía. El slug no cambia
- [x] **Bot de WhatsApp para farmacias** (en producción 2026-12-03). Cloud API oficial en el portafolio ADSystemSoftware (ya verificado), con una cuenta de WhatsApp Business propia «MyFarma» (creada 2026-12-03) y el número +507 6003-0522, nombre visible «MyFarma». El +507 6639-4993 y la app **Mueli** quedan para ADSystemSoftware. Flujo: el lunes 9:00 (`WHATSAPP_WEEKLY=1`) cada sucursal que aceptó recibe la plantilla `myfarma_existencia` (Sí / Ahora no / No escribir más); «Sí» → un mensaje por medicamento escaso con botones Hay / Pocas / No hay; cada toque es un reporte `source = PHARMACY` («La farmacia (WhatsApp)») que recalcula la disponibilidad y dispara alertas. Para no quemar el número: solo a quien aceptó (`branches.whatsapp_opt_in_at`), una vez por semana, «BAJA» o «No escribir más» lo apaga, mensajes repetidos de Meta se ignoran. Webhook `https://myfarma.net/api/whatsapp` (firma `X-Hub-Signature-256` con `WHATSAPP_APP_SECRET`), lógica en `src/worker/whatsapp.ts`, reglas puras con tests en `src/lib/whatsapp.ts`. El WhatsApp y el permiso de cada sucursal se guardan en `/admin/llamadas` («Enviar el mensaje ahora» para probar). Plantilla: `pnpm wa:template <WABA_ID>`. Probado en local contra un servidor que imita a Meta
  - Configurado 2026-12-03: app de Meta MyFarma en el portafolio ADSystemSoftware, variables en `/opt/myfarma/.env`, worker con «+ WhatsApp», webhook verificado. Plantilla `myfarma_existencia` enviada a revisión como **Utilidad** con el texto «Su actualización semanal de existencia para {{1}} en MyFarma está pendiente. ¿Desea completarla ahora?» y sin pie: con «Escriba BAJA…» o un texto que presentaba MyFarma, Meta la marcaba como marketing. Aprobada; WABA `1473085478250317` con método de pago. **Los webhooks no llegaban hasta publicar la app (modo Live)**. Probado con el celular del dueño (encuesta completa). El webhook registra en el log del app los envíos que Meta no entrega (`WhatsApp no entregado a …: <código>`). Falta: farmacias que acepten y luego `WHATSAPP_WEEKLY=1`
- [x] **Bot de WhatsApp para pacientes** (mismo número; código listo 2026-12-03). Cualquier número que no es de una sucursal: escribe «busco metotrexato» → se quitan saludos y muletillas (`searchTerms`), misma búsqueda difusa que la web (`src/server/search-core.ts`, sin Next) → si hay varios, lista para elegir; si hay uno, dónde lo han reportado en los últimos 30 días (5 sucursales, del más reciente; con «Ver las más cercanas» pide la ubicación con el botón nativo y ordena por distancia) + enlace a la ficha. «Avísame cuando haya» crea una alerta normal con canal `WHATSAPP`, dueño `alerts.whatsapp` (sin cuenta; `user_id` ahora es opcional, un CHECK exige uno de los dos), a 10 km de su ubicación o en todo Panamá si no la mandó; máximo 10 por número. El aviso sale de `dispatch-alerts.ts` con la plantilla `myfarma_alerta` (Utilidad: «Aviso que pidió en MyFarma: hay reporte de {{1}} en {{2}} ({{3}})…», botón «Ya no avisarme» con el id de la alerta). «BAJA» borra sus alertas y su número. Todo lo demás va dentro de la ventana de 24 h que abre el paciente: no tiene costo. Estado de la conversación en Redis (`wa:p:<número>`, 24 h), límite de 30 mensajes cada 10 min. Lógica en `src/worker/whatsapp-patients.ts`. Privacidad actualizada. Probado en local contra el servidor que imita a Meta (incluido el aviso de alerta)
  - Plantilla `myfarma_alerta` aprobada (2026-12-03). Probado en producción con el celular del dueño. En la web: «Pregúntanos por WhatsApp» (`src/components/site/whatsapp-bot.tsx`) en la portada, cada medicamento (tras las 3 primeras sucursales) y el pie; evento Umami `whatsapp-bot`
- [x] Umami Cloud (sin cookies, sin query string, respeta «No rastrear»): visitas + eventos reporte, alerta, ubicacion, como-llegar, llamar, busqueda-sin-resultado. ID del sitio = variable `UMAMI_WEBSITE_ID` del repo. Web Vitals reales: los mide Sentry (10 % de las visitas)
- [x] Sentry (org `adrian-diaz`, proyecto `myfarma`): web, navegador y worker, sin datos personales (`src/lib/sentry-scrub.ts`). DSN, org y proyecto son variables del repo; `SENTRY_AUTH_TOKEN` (secret) sube los source maps en cada build de la imagen
- [x] Lighthouse CI en el job e2e (`lighthouserc.json`): error si baja accesibilidad o buenas prácticas de 0.95, CLS > 0.1 o el JS pasa de 1 MB; rendimiento: inicio ≥ 0.7 y resultados ≥ 0.6 (error), ficha ≥ 0.8 (aviso); TBT ≤ 300 ms en las tres. El CI varía mucho entre corridas (inicio dio 0.75, 0.98 y 0.78 seguidas): los límites frenan regresiones grandes, no ruido. Accesibilidad en 100 (contraste de ok/warn/bad/muted, aria en filtros, `<dl>` de la ficha). Sentry del navegador se carga diferido: +3 KB gzip en la carga inicial en vez de +67 KB
- [x] LCP de resultados (~10 s en Lighthouse, celular lento; la tesela del mapa era el elemento más grande): en el celular el mapa empieza cerrado (barra «Cerca de… · Usar mi ubicación · Ver en el mapa») y Leaflet y las teselas solo se piden al abrirlo (`src/components/results/map-panel.tsx`). En computadora sigue al lado de la lista
- [x] Etiqueta "Beta" en lugar de "Datos de ejemplo" y nuevo texto del pie
- [x] Ubicación real: "Tu zona" en la barra pide la ubicación y la recuerda (cookie `myfarma-loc`, ~100 m, 30 días, solo en el navegador); resultados la leen en el servidor; "Olvidar ubicación"
- [x] Teléfono de la ficha como enlace `tel:` ("Llamar")
- [x] Lanzamiento (2026-12-03): `INDEXING=1` y `ROBOTS_TAG=all` en el `.env` del servidor; robots.txt abierto y sitemap con 41 páginas. Search Console con el sitemap listo. Falta la revisión legal de `/privacidad` y `/terminos`

**Para la próxima sesión (trucos del entorno)**

- Después de `prisma migrate dev`, reiniciar `pnpm dev` y `pnpm worker`: si no, siguen con el cliente de Prisma viejo
- Si el navegador se recarga solo en bucle en desarrollo (o tras correr `pnpm build` con `pnpm dev` abierto): parar `pnpm dev`, borrar `.next/dev` y volver a arrancar
- Los e2e de alertas y moderación necesitan `pnpm worker` corriendo y `ADMIN_EMAILS` con `e2e-admin@myfarma.local` en el `.env` local
- El límite de 5 enlaces por hora también frena los e2e repetidos: `docker compose exec redis redis-cli --scan --pattern "rl:signin*"` y borrar esas claves
- Si la app local da "Algo falló", revisar que Docker Desktop esté abierto (`pnpm services:up`)
- `prisma migrate dev` no corre sin terminal interactiva: generar el SQL con `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` en una carpeta nueva de `prisma/migrations` y aplicar con `pnpm db:deploy` + `pnpm db:generate`
- Los e2e en local fallan en paralelo porque `pnpm dev` compila lento al entrar por correo: `pnpm exec playwright test --workers=1` (en el CI pasan)
- Lighthouse en local: `pnpm build`, `pnpm start` y `CHROME_PATH=<chromium de Playwright> pnpm lighthouse`
- Deploy: un push que solo toca `.md` no despliega (`gh workflow run deploy.yml` si hace falta) y relanzar un deploy sin cambios sale de la caché de Docker (no sube source maps a Sentry)
- `gh secret set` no puede pedir el valor en Git Bash (MinTTY): `read -rs X` y luego `printf '%s' "$X" | gh secret set NOMBRE`
- Sentry v11: `withSentryConfig` se importa de `@sentry/nextjs/config` y la privacidad va en `dataCollection` (ya no existe `sendDefaultPii`)

## F2 en detalle (siguiente sesión)

### Antes de empezar: lo que prepara el dueño del proyecto

- [x] **Google OAuth** (Google Cloud Console → APIs y servicios → Credenciales → ID de cliente OAuth, tipo "Aplicación web").
  - Orígenes autorizados: `https://myfarma.net` y `http://localhost:3000`
  - URI de redirección: `https://myfarma.net/api/auth/callback/google` y `http://localhost:3000/api/auth/callback/google`
  - Pantalla de consentimiento: nombre "MyFarma", correo de soporte, dominio `myfarma.net`
  - Entregar: `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET`
- [x] **Correo transaccional** para los enlaces mágicos en producción. Recomendado: **Resend** (3,000 correos/mes gratis).
  - Verificar el dominio `myfarma.net` (registros SPF/DKIM en Cloudflare)
  - Entregar: API key o credenciales SMTP; remitente `MyFarma <hola@myfarma.net>`
- [x] **Cloudflare R2** activado (pide tarjeta; el plan gratis de 10 GB alcanza).
  - Buckets: `myfarma-backups` (privado) y `myfarma-photos` (F2b)
  - Token de API con permisos de lectura y escritura solo para esos buckets
  - Entregar: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`

> Credenciales listas el 2026-11-25. En el servidor: `AUTH_*`, `SMTP_*` (Resend por el puerto **2465**, porque DigitalOcean bloquea 25/465/587), `R2_*` y `ALERT_EMAIL`.
>
> Los secretos de producción se cargan en `/opt/myfarma/.env` del servidor y, si el CI los necesita, con `gh secret set` desde Git Bash (no CMD).

### F2a · Cuentas y reportes

**0. Backups (antes de cualquier dato real)** ✅

- [x] `deploy/backup.sh` con timer de systemd (03:00): `pg_dump -Fc` → rclone → R2 `myfarma-backups/AAAA/MM/DD.dump`
- [x] Retención de 30 días (regla de ciclo de vida en el bucket)
- [x] `deploy/restore.sh` (prueba en base temporal, `--list`, `--real`) y **prueba real de restauración** hecha el 2026-11-25
- [x] Alerta por correo (Resend → `ALERT_EMAIL`) si el backup falla; último backup visible en `/api/health`

**1. Login (Auth.js)** ✅

- [x] Modelos de Auth.js en Prisma (Account, Session, VerificationToken) + migración
- [x] Proveedores: Google y enlace por correo (nodemailer → Mailpit en local, Resend por el puerto 2465 en producción). Máximo 5 enlaces por hora por correo
- [x] Sesiones en base de datos; `AUTH_SECRET` en el `.env` del servidor
- [x] Páginas: `/entrar` (Google o correo), `/entrar/revisa`, `/cuenta` (nombre público editable, mis reportes, salir)
- [x] Header: botón "Entrar" o iniciales (enlace a `/cuenta`)
- [x] Nombre público: nombre + inicial ("Mariela G."); nunca el correo (`src/lib/people.ts`)
- [x] Sesión dentro de `<Suspense>` con `currentUser()` (llama a `connection()` antes de `auth()`: Auth.js usa `crypto` y eso no puede pasar en el prerender)

**2. Reportar** ✅

- [x] `/reportar` con el diseño del prototipo: medicamento, sucursal, Hay / Quedan pocas / No hay, precio opcional, vista previa en vivo (la foto llega en la F2b)
- [x] Atajo desde la ficha de sucursal: `/reportar?med=<slug>&sucursal=<slug>`; sin sesión pide entrar y vuelve con todo elegido
- [x] Server Action con validación Zod y sesión obligatoria
- [x] Transacción con candado por (sucursal, medicamento): crear `Report` → recalcular `Availability` (reglas puras en `src/lib/availability-rules.ts`)
- [x] `updateTag` de disponibilidad, resumen, reportes y "mis reportes": el cambio se ve al instante
- [x] Límites con Redis: 10 reportes por hora por usuario; misma sucursal + medicamento cada 30 min
- [x] Pantalla de éxito ("¡Gracias!") con confeti, como en el prototipo
- [x] El seed deja de crear reportes de ejemplo en producción (`SEED_DEMO=0`, fijo en el compose desde el 2026-11-26)

**3. Confirmaciones** ✅

- [x] "Sí había / Ya no había" (o "Tampoco había / Sí había" sobre un No hay) en la ficha, con `useOptimistic`
- [x] Reglas: un voto por usuario por reporte vigente (se puede cambiar), no se confirma el propio; la observación más nueva gana
- [x] El historial muestra quién confirmó y quién no coincidió (nombre público)

**4. Pruebas** ✅

- [x] Vitest (`pnpm test`): reglas de disponibilidad, precio, nombre público, redirección segura. Falta: límites de uso contra Redis
- [x] Playwright (`pnpm test:e2e`): entrar con correo (Mailpit) → reportar → otra persona confirma → el estado cambia para todos
- [x] Job `e2e` en el CI con Postgres/PostGIS, Redis y Mailpit; el deploy espera a que pase

### F2b · Fotos ✅

Dos buckets: `myfarma-uploads` (privado, originales, se borran solos al día) y `myfarma-photos` (público en `img.myfarma.net`, solo variantes limpias).

- [x] URL firmada de R2 (5 min, solo `image/webp` o `image/jpeg`, tamaño exacto firmado, máx. 4 MB, 20 por hora, solo con sesión, clave `u/<userId>/…`)
- [x] En el cliente: endereza, reduce a 1600 px y convierte a WebP (JPEG si el navegador no puede) antes de subir
- [x] Contenedor `worker` (BullMQ + `sharp`, imagen de 441 MB): quita EXIF/GPS, genera AVIF y WebP en 400/800/1200 px, borra el original y avisa a la app (`/api/internal/revalidate`, bloqueada en Caddy)
- [x] Estados `PENDING → READY | FAILED | HIDDEN`; barrido cada 5 min de las pendientes (Redis no guarda la cola en disco); botón "Ocultar foto" para ADMIN que borra las variantes
- [x] `img.myfarma.net` con `Cache-Control: immutable`; `<picture>` con AVIF + WebP y `srcset` (en vez de un loader de `next/image`)
- [x] Prueba: Vitest confirma que una foto con GPS sale sin EXIF; Playwright (`E2E_PHOTOS=1`, no corre en el CI) sube una foto real y verifica la variante pública

### F3 · Alertas ✅

- [x] Modelos `Alert` (centro PostGIS por trigger, radio 1–10 km, canales, activa, `lastNotifiedAt`), `AlertDelivery` (una por alerta y reporte) y `PushSubscription`
- [x] `/alertas` con el diseño del prototipo: medicamento, "Mi ubicación" o barrio, radar con las sucursales del radio y cuántas tienen hoy, canales Correo/Celular; lista con pausar, borrar y "Probar aviso al celular". Máximo 10 alertas por persona; el punto se guarda redondeado a ~100 m
- [x] Disparo: un reporte o confirmación que deja "Hay"/"Quedan pocas" encola un trabajo; el worker toma las alertas con `UPDATE … RETURNING` (`ST_DWithin`, nunca a quien reportó, máximo 1 aviso cada 12 h) y manda correo y/o push
- [x] Correo con "Ver detalle", "Cómo llegar" y baja: página con botón (los filtros de correo abren enlaces solos) + `List-Unsubscribe` de un clic (RFC 8058)
- [x] Web Push con VAPID (`web-push`); se borran las suscripciones que el navegador dio de baja (404/410)
- [x] PWA: `manifest.ts`, íconos normal/maskable/badge, `public/sw.js` (solo push, sin caché). En iPhone el push requiere instalar la app (la página lo explica)
- [x] Pruebas: Vitest (firmas, radar) y Playwright (alerta → reporte en el radio → correo en Mailpit → baja). El push real no se puede probar sin interfaz: se prueba a mano con "Probar aviso al celular"

### F4 · Moderación y pulido ✅

- [x] Panel `/admin` (solo ADMIN; los correos de `ADMIN_EMAILS` quedan como admin al entrar): cifras del día y la semana, reportes con filtros (todos, con foto, ocultos) y paginación por cursor, ocultar/mostrar reporte (recalcula la disponibilidad), quitar foto, bloquear cuenta (con o sin ocultar todos sus reportes); `/admin/usuarios` con búsqueda
- [x] Cuentas bloqueadas: pueden buscar, pero no reportar, confirmar, subir fotos ni crear alertas
- [x] `/privacidad` y `/terminos` (borradores según la Ley 81 de 2019; **validar con alguien que conozca la ley antes del lanzamiento**), enlaces en el pie de página y en `/entrar`
- [x] "Borrar mi cuenta" en `/cuenta`: borra cuenta, alertas, avisos y confirmaciones; los reportes quedan como «Paciente»
- [x] 404 reales: `src/proxy.ts` responde 404 a medicamentos, sucursales y condiciones que no existen (con Cache Components la página ya no puede cambiar el estado una vez que empieza a enviarse)
- [x] SEO listo pero apagado: `robots.ts` y `sitemap.ts` se abren con `INDEXING=1`; el `X-Robots-Tag` de Caddy sale de `ROBOTS_TAG`. Vistas previas (OpenGraph) con la marca para la portada y cada medicamento
- [x] Marcadores agrupados en el mapa (hoy `supercluster`; el grupo es verde si alguna sucursal tiene existencia)
- [x] Errores: `error.tsx` (con "sin conexión"), `global-error.tsx` y el buscador distingue "sin red" de "sin resultados"
- [x] Modo oscuro revisado en todas las pantallas; el mapa se oscurece con un filtro
- [x] Logs de Docker con rotación (3 × 10 MB por servicio), como dice la política de privacidad
- [x] Pruebas: Playwright de moderación (bloquear oculta los reportes e impide reportar)

## Rendimiento (checklist obligatorio)

Cada punto se aplica desde la fase en que aparece la funcionalidad, no al final.

| Punto                                  | Cómo se cumple                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Renderizar en servidor o en build      | Server Components. Inicio y `/m/[slug]` estáticos con `revalidateTag` cuando entra un reporte                                                                                                                 |
| Skeletons                              | `loading.tsx` por ruta + `<Suspense>` con streaming                                                                                                                                                           |
| JS dividido por página                 | Lo hace el App Router por ruta; `next/dynamic` para mapa, radar y subidor de fotos                                                                                                                            |
| Debounce en búsqueda                   | 250 ms + `AbortController` que cancela la petición anterior                                                                                                                                                   |
| Sin llamadas duplicadas                | `cache()` de React en el servidor y TanStack Query en el cliente                                                                                                                                              |
| Peticiones en paralelo                 | `Promise.all` en Server Components, sin cascadas                                                                                                                                                              |
| UI optimista                           | `useOptimistic` en confirmaciones, reportes y alertas                                                                                                                                                         |
| Sin N+1 / solo columnas necesarias     | Resultados en una sola consulta SQL (disponibilidad + sucursal + distancia) con `select` explícito; log de consultas en desarrollo                                                                            |
| Índices                                | GIST en `Branch.location` y `Alert.center`; GIN trigram en nombres y alias de medicamentos; `(medicationId, status)` en Availability; `(branchId, medicationId, createdAt)` y `(userId, createdAt)` en Report |
| Paginación                             | Por cursor en historial, feed y admin                                                                                                                                                                         |
| Listas virtualizadas                   | TanStack Virtual en historial y tablas de admin                                                                                                                                                               |
| Pool de conexiones                     | Pool de Prisma con `connection_limit`; PgBouncer al escalar a varias instancias                                                                                                                               |
| Servidor cerca de la DB                | App y Postgres en el mismo droplet                                                                                                                                                                            |
| Caché Redis                            | Disponibilidad por medicamento y autocompletado (TTL corto, se invalida al reportar)                                                                                                                          |
| Cola de trabajos                       | Fotos, correos, push y disparo de alertas en BullMQ                                                                                                                                                           |
| Timeouts externos                      | `AbortSignal.timeout()` en SMTP, push, R2 y OAuth; los reintentos los hace la cola                                                                                                                            |
| Compresión                             | `encode zstd gzip` en Caddy; Brotli en Cloudflare                                                                                                                                                             |
| Estáticos en CDN y caché del navegador | Archivos con hash y `Cache-Control: immutable` de 1 año, en caché de Cloudflare                                                                                                                               |
| Fuentes                                | `next/font` (alojadas en el propio servidor), variables y solo el subconjunto latino                                                                                                                          |
| Imágenes                               | Variantes AVIF/WebP pregeneradas, `srcset`, `loading="lazy"` fuera de pantalla                                                                                                                                |
| Scripts de terceros                    | `next/script` con `lazyOnload`                                                                                                                                                                                |
| Re-renders                             | Poco estado en el cliente y React Compiler activado                                                                                                                                                           |
| Dependencias sin usar                  | `knip` en CI + presupuesto de bundle                                                                                                                                                                          |
| Peticiones lentas                      | OpenTelemetry → Sentry, con tracing de Prisma                                                                                                                                                                 |
| Usuarios reales                        | `useReportWebVitals` → Umami; Lighthouse CI con 4G lenta; pruebas en un Android de gama baja                                                                                                                  |
| Varias instancias                      | App sin estado propio (sesiones en DB, estado compartido en Redis); Caddy puede repartir entre réplicas                                                                                                       |
| IA token a token                       | No aplica en el MVP; si el bot usa IA, la respuesta se transmite por streaming                                                                                                                                |

## Imágenes (fotos de reportes)

1. **En el cliente:** se redimensiona a 1600 px como máximo y se convierte a WebP antes de subir (unos 200 KB en vez de 4 MB).
2. **Subida directa a R2** con una URL firmada de corta duración. La foto no pasa por el droplet.
3. **El worker (BullMQ + `sharp`):** borra el EXIF (incluido el **GPS**), genera AVIF y WebP en 400, 800 y 1200 px y borra el original.
4. **Entrega** desde un subdominio en Cloudflare con caché `immutable`. `next/image` usa un loader propio, así no se optimiza en el servidor.
5. **Moderación:** la foto queda `pending` hasta que el worker la procesa; el admin puede ocultarla.

## Datos iniciales (lo más laborioso fuera del código)

1. **Medicamentos:** 30 a 50 crónicos que suelen escasear en la CSS: artritis, diabetes, hipertensión, tiroides, lupus, anticoagulantes, etc. Cada uno con principio activo, concentración y presentación.
2. **Cadenas y sucursales reales:** nombre, dirección, teléfono, horario y coordenadas. Se cargan desde un CSV que llenamos a mano con datos públicos (páginas de "sucursales" de cada cadena). Las coordenadas se toman marcando el punto en el mapa, para no depender de un geocodificador.
3. **Sin reportes inventados en producción.** Los primeros reportes los hacen la beta y tu hermana.

## Legal y privacidad

- Aviso visible: MyFarma informa, no vende, y los medicamentos con receta requieren receta.
- Política de privacidad alineada con la ley de protección de datos personales de Panamá (Ley 81 de 2019). Antes del lanzamiento hay que validarla con alguien que conozca la ley.
- No se usan logos ni marcas de las cadenas sin permiso; se muestra su nombre como dato.

## Para el portafolio

- README con capturas, diagrama de arquitectura y la historia del proyecto (el problema real de tu hermana).
- Demo pública con datos de ejemplo separada de producción, o un modo demo.
- Decisiones técnicas documentadas: PostGIS, frescura de datos, reglas contra abuso.
