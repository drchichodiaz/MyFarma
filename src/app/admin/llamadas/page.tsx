import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/ui/icon";
import { timeAgo } from "@/lib/format";
import { RECALL_DAYS, getBranchCall, getCallQueue, requireAdmin } from "@/server/services/admin";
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

  const [{ queue, progress, whatsapp }, now] = await Promise.all([getCallQueue(), requestTime()]);
  const selectedId = Number(sp.sucursal) || queue[0]?.id || 0;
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
        <ol className="order-2 flex flex-col divide-y divide-line overflow-hidden rounded-[1.6rem] bg-surface shadow-soft lg:order-1">
          {queue.map((b, i) => (
            <li key={b.id}>
              <Link
                href={`/admin/llamadas?sucursal=${b.id}`}
                aria-current={b.id === selectedId ? "true" : undefined}
                className={`flex gap-3 px-4 py-3 transition hover:bg-surface2 ${b.id === selectedId ? "bg-surface2" : ""}`}
              >
                <span className="font-mono text-xs font-bold text-muted">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold text-muted">{b.chainName}</span>
                  <span className="block truncate font-bold">{b.name}</span>
                  <span className="block text-xs text-muted">
                    {b.lastCalledAt ? `Llamada ${timeAgo(b.lastCalledAt, now)}` : "Nunca llamada"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
          {!queue.length && (
            <li className="px-4 py-6 text-sm font-semibold text-muted">
              No hay sucursales con teléfono.
            </li>
          )}
        </ol>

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
              meds={call.meds.map((m) => ({
                ...m,
                confirmedAt: m.confirmedAt ? new Date(m.confirmedAt).getTime() : null,
              }))}
            />
          </section>
        ) : (
          <p className="order-1 rounded-2xl bg-surface2 p-5 text-sm font-semibold text-muted lg:order-2">
            Esa sucursal no existe.
          </p>
        )}
      </div>
    </div>
  );
}
