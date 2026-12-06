import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/ui/icon";
import { timeAgo } from "@/lib/format";
import {
  CALL_SEARCH_LIMIT,
  RECALL_DAYS,
  getBranchCall,
  getCallQueue,
  requireAdmin,
} from "@/server/services/admin";
import { requestTime } from "@/server/time";
import { skipBranchCallAction } from "../actions";
import { NoAdmin } from "../no-admin";
import { formatWhatsapp, panamaWhatsapp } from "@/lib/whatsapp";
import { whatsappEnabled } from "@/server/whatsapp-api";
import { BranchCallForm } from "./branch-call-form";
import { WhatsappForm } from "./whatsapp-form";

export const metadata: Metadata = { title: "Llamadas" };

export default function CallsPage({ searchParams }: PageProps<"/admin/llamadas">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-[2rem]" />}>
      <Calls searchParams={searchParams} />
    </Suspense>
  );
}

async function Calls({
  searchParams,
}: {
  searchParams: PageProps<"/admin/llamadas">["searchParams"];
}) {
  const [admin, sp] = await Promise.all([requireAdmin(), searchParams]);
  if (!admin) return <NoAdmin />;

  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const chainId = Number(sp.cadena) || 0;
  const [{ queue, progress, whatsapp, chains, filtered }, now] = await Promise.all([
    getCallQueue({ q, chainId }),
    requestTime(),
  ]);
  const selectedId = Number(sp.sucursal) || queue[0]?.id || 0;
  const position = queue.findIndex((b) => b.id === selectedId);
  const nextId = position >= 0 ? queue[position + 1]?.id : undefined;
  /** Campos ocultos para que guardar o saltar vuelva a la misma lista filtrada. */
  const returnFields = filtered && (
    <>
      {q && <input type="hidden" name="q" value={q} />}
      {chainId > 0 && <input type="hidden" name="cadena" value={chainId} />}
      {nextId && <input type="hidden" name="siguiente" value={nextId} />}
    </>
  );
  /** Enlace a una sucursal que conserva el filtro. */
  const branchHref = (id: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (chainId) params.set("cadena", String(chainId));
    params.set("sucursal", String(id));
    return `/admin/llamadas?${params}`;
  };
  const call = selectedId ? await getBranchCall(selectedId) : null;
  const saved = Number(sp.guardados) || 0;
  const pct = progress.total ? Math.round((progress.recent / progress.total) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-[2rem] bg-surface p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight">Llamadas de hoy</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Las sucursales que hace más tiempo nadie llama, alternando cadenas. Pregunta primero
              por los escasos; lo que guardes sale como «MyFarma (llamada)» y avisa a las alertas.
            </p>
          </div>
          <div className="text-right text-sm">
            <b className="font-display text-2xl tabular-nums">
              {progress.recent}/{progress.total}
            </b>
            <div className="text-xs text-muted">llamadas en los últimos {RECALL_DAYS} días</div>
            <div className="mt-1 text-xs font-bold text-ok">
              {whatsapp} {whatsapp === 1 ? "farmacia aceptó" : "farmacias aceptaron"} el WhatsApp
            </div>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
          <div className="h-full rounded-full bg-ok" style={{ width: `${pct}%` }} />
        </div>
        {sp.editada && (
          <p role="status" className="mt-3 text-sm font-semibold text-ok">
            Datos guardados.
          </p>
        )}
        {sp.nueva && (
          <p role="status" className="mt-3 text-sm font-semibold text-ok">
            {sp.nueva === "enviada"
              ? "Farmacia agregada. La encuesta va en camino a su WhatsApp: que toquen «Sí» y contesten."
              : "Farmacia agregada. Ya aparece en el mapa."}
          </p>
        )}
        {(saved > 0 || sp.salto) && (
          <p role="status" className="mt-3 text-sm font-semibold text-ok">
            {saved > 0
              ? `Guardados ${saved} reportes. Sigue con la próxima.`
              : "Quedó para más tarde. Sigue con la próxima."}
          </p>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-bold">Guion de la llamada</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
            <li>«Buenas, ¿me ayuda con una consulta de existencia?»</li>
            <li>
              «¿Tienen <i>metotrexato de 2,5 mg en tabletas</i>? ¿A qué precio?» Sigue con 2 o 3
              escasos más.
            </li>
            <li>Si preguntan para qué: «Es para un paciente».</li>
            <li>Marca lo que te dijeron y «Guardar y seguir». Si no contestan: «No contestó».</li>
          </ol>
        </details>
      </div>

      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start">
        <div className="order-2 flex flex-col gap-3 lg:order-1">
          <form
            method="get"
            role="search"
            className="flex flex-col gap-2 rounded-[1.6rem] bg-surface p-4 shadow-soft"
          >
            <label className="flex flex-col gap-1.5 text-sm font-extrabold">
              Buscar sucursal
              <input
                name="q"
                type="search"
                defaultValue={q}
                placeholder="Nombre o dirección"
                autoComplete="off"
                className="input py-2.5 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-extrabold">
              Cadena
              <select name="cadena" defaultValue={chainId || ""} className="input py-2.5 text-sm">
                <option value="">Todas</option>
                {chains.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.branches})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-3">
              <button type="submit" className="btn-primary flex-1 justify-center">
                Filtrar
              </button>
              {filtered && (
                <Link href="/admin/llamadas" className="text-sm font-bold underline">
                  Ver la cola
                </Link>
              )}
            </div>
            <p className="text-xs text-muted">
              {filtered
                ? queue.length >= CALL_SEARCH_LIMIT
                  ? `Primeras ${CALL_SEARCH_LIMIT}; afina la búsqueda para ver más.`
                  : `${queue.length} ${queue.length === 1 ? "sucursal" : "sucursales"}, con o sin teléfono.`
                : "Sin filtro: la cola de las 10 que toca llamar."}
            </p>
          </form>
          <ol className="flex flex-col divide-y divide-line overflow-hidden rounded-[1.6rem] bg-surface shadow-soft">
            {queue.map((b, i) => (
              <li key={b.id}>
                <Link
                  href={branchHref(b.id)}
                  aria-current={b.id === selectedId ? "true" : undefined}
                  className={`flex gap-3 px-4 py-3 transition hover:bg-surface2 ${b.id === selectedId ? "bg-surface2" : ""}`}
                >
                  <span className="font-mono text-xs font-bold text-muted">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-bold text-muted">{b.chainName}</span>
                    <span className="block truncate font-bold">{b.name}</span>
                    <span className="block text-xs text-muted">
                      {b.lastCalledAt ? `Llamada ${timeAgo(b.lastCalledAt, now)}` : "Nunca llamada"}
                      {!b.phone && " · sin teléfono"}
                      {b.whatsappOn && <b className="text-ok"> · WhatsApp</b>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
            {!queue.length && (
              <li className="px-4 py-6 text-sm font-semibold text-muted">
                {filtered ? "Ninguna sucursal coincide." : "No hay sucursales con teléfono."}
              </li>
            )}
          </ol>
        </div>

        {call ? (
          <section className="order-1 flex flex-col gap-4 lg:order-2">
            <div className="flex flex-col gap-4 rounded-[1.6rem] bg-surface p-5 shadow-soft sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="eyebrow">{call.branch.chain.name}</div>
                <h3 className="font-display text-2xl font-extrabold tracking-tight">
                  {call.branch.name}
                </h3>
                <p className="text-sm text-muted">{call.branch.address}</p>
                <p className="mt-1 text-xs text-muted">
                  {call.branch.hours && `${call.branch.hours} · `}
                  {call.branch.lastCalledAt
                    ? `Última llamada ${timeAgo(call.branch.lastCalledAt, now)}`
                    : "Nunca llamada"}
                </p>
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold">
                  <Link href={`/admin/farmacias/${call.branch.id}/editar`} className="underline">
                    Editar datos
                  </Link>
                  <Link
                    href={`/admin/sucursales?cadena=${call.branch.chain.id}&sucursal=${call.branch.id}`}
                    className="underline"
                  >
                    Mover el punto
                  </Link>
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2">
                {call.branch.phone && (
                  <a
                    href={`tel:${call.branch.phone.replace(/[^\d+]/g, "")}`}
                    className="btn-primary justify-center"
                  >
                    <Icon name="phone" className="size-4" />
                    {call.branch.phone}
                  </a>
                )}
                <form action={skipBranchCallAction}>
                  <input type="hidden" name="branchId" value={call.branch.id} />
                  {returnFields}
                  <button type="submit" className="btn-ghost w-full justify-center">
                    No contestó
                  </button>
                </form>
              </div>
            </div>

            <WhatsappForm
              key={`wa-${call.branch.id}`}
              branchId={call.branch.id}
              whatsapp={call.branch.whatsapp ? formatWhatsapp(call.branch.whatsapp) : null}
              suggested={
                call.branch.phone && panamaWhatsapp(call.branch.phone)
                  ? formatWhatsapp(panamaWhatsapp(call.branch.phone)!)
                  : null
              }
              optInLabel={
                call.branch.whatsappOptInAt ? timeAgo(call.branch.whatsappOptInAt, now) : null
              }
              optOutLabel={
                call.branch.whatsappOptOutAt ? timeAgo(call.branch.whatsappOptOutAt, now) : null
              }
              canSend={
                whatsappEnabled &&
                Boolean(call.branch.whatsappOptInAt) &&
                !call.branch.whatsappOptOutAt
              }
            />

            <BranchCallForm
              key={call.branch.id}
              branchId={call.branch.id}
              now={now}
              returnFields={returnFields}
              meds={call.meds.map((m) => ({
                ...m,
                confirmedAt: m.confirmedAt ? new Date(m.confirmedAt).getTime() : null,
              }))}
            />
          </section>
        ) : (
          <p className="order-1 rounded-2xl bg-surface2 p-5 text-sm font-semibold text-muted lg:order-2">
            {selectedId ? "Esa sucursal no existe." : "Elige una sucursal de la lista."}
          </p>
        )}
      </div>
    </div>
  );
}
