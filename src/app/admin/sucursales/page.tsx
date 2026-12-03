import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/ui/icon";
import { getPinBranches, getPinChains, requireAdmin } from "@/server/services/admin";
import { NoAdmin } from "../no-admin";
import { PinEditor } from "./pin-editor";

export const metadata: Metadata = { title: "Sucursales" };

export default function BranchPinsPage({ searchParams }: PageProps<"/admin/sucursales">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-[2rem]" />}>
      <BranchPins searchParams={searchParams} />
    </Suspense>
  );
}

const href = (chainId: number, branchId?: number) =>
  `/admin/sucursales?cadena=${chainId}${branchId ? `&sucursal=${branchId}` : ""}`;

async function BranchPins({
  searchParams,
}: {
  searchParams: PageProps<"/admin/sucursales">["searchParams"];
}) {
  const [admin, sp] = await Promise.all([requireAdmin(), searchParams]);
  if (!admin) return <NoAdmin />;

  const chains = await getPinChains();
  const chain = chains.find((c) => c.id === Number(sp.cadena));
  const branches = chain ? await getPinBranches(chain.id) : [];
  const branch =
    branches.find((b) => b.id === Number(sp.sucursal)) ??
    branches.find((b) => !b.coordsCheckedAt) ??
    branches[0];
  const total = chains.reduce((n, c) => n + c.total, 0);
  const checked = chains.reduce((n, c) => n + c.checked, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-[2rem] bg-surface p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">
            Puntos de las sucursales
          </h2>
          <span className="font-mono text-sm text-muted">
            {checked} de {total} revisadas
          </span>
        </div>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Muchas sucursales quedaron con el punto aproximado de la hoja. Corrígelo aquí: lo que
          guardes ya no lo pisa el CSV en el próximo deploy, y las distancias y el mapa cambian al
          instante.
        </p>
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Cadenas">
          {chains.map((c) => (
            <Link
              key={c.id}
              href={href(c.id)}
              aria-current={c.id === chain?.id ? "page" : undefined}
              className={`chip ${c.id === chain?.id ? "chip-on" : ""}`}
            >
              {c.name}
              <span className="font-mono text-xs opacity-70">
                {c.checked}/{c.total}
              </span>
            </Link>
          ))}
        </nav>
      </div>

      {chain && branch ? (
        <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
          <ul className="order-2 flex flex-col gap-1 rounded-[2rem] bg-surface p-2 shadow-soft lg:order-1 lg:max-h-[40rem] lg:overflow-y-auto">
            {branches.map((b) => (
              <li key={b.id}>
                <Link
                  href={href(chain.id, b.id)}
                  aria-current={b.id === branch.id ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-2xl px-3 py-2 text-sm ${
                    b.id === branch.id ? "bg-surface2 font-bold" : "hover:bg-surface2"
                  }`}
                >
                  {b.coordsCheckedAt ? (
                    <Icon name="check" className="size-4 shrink-0 text-ok" />
                  ) : (
                    <span className="size-4 shrink-0 rounded-full border-2 border-line" />
                  )}
                  <span className="truncate">{b.name}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="order-1 flex min-w-0 flex-col gap-3 lg:order-2">
            {sp.listo && (
              <p className="rounded-2xl bg-ok/15 p-4 text-sm font-semibold text-ok" role="status">
                Listo: todas las sucursales de {chain.name} están revisadas.
              </p>
            )}
            <PinEditor
              key={branch.id}
              branch={{
                id: branch.id,
                name: branch.name,
                chainName: chain.name,
                address: branch.address,
                lat: branch.lat,
                lng: branch.lng,
                placeId: branch.placeId,
                checked: branch.coordsCheckedAt != null,
              }}
            />
          </div>
        </div>
      ) : (
        <p className="rounded-2xl bg-surface2 p-5 text-sm font-semibold text-muted">
          Elige una cadena para revisar sus sucursales.
        </p>
      )}
    </div>
  );
}
