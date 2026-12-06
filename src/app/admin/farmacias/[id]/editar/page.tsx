import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getBranchForEdit, getChainOptions, requireAdmin } from "@/server/services/admin";
import { NoAdmin } from "../../../no-admin";
import { EditBranchForm } from "./edit-branch-form";

export const metadata: Metadata = { title: "Editar farmacia" };

/** Corregir o completar los datos de una sucursal (la ubicación y el WhatsApp van aparte). */
export default function EditBranchPage({ params }: PageProps<"/admin/farmacias/[id]/editar">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-[2rem]" />}>
      <EditBranch params={params} />
    </Suspense>
  );
}

async function EditBranch({
  params,
}: {
  params: PageProps<"/admin/farmacias/[id]/editar">["params"];
}) {
  const [admin, { id }] = await Promise.all([requireAdmin(), params]);
  if (!admin) return <NoAdmin />;
  const branchId = Number(id);
  const [branch, chains] = await Promise.all([
    Number.isInteger(branchId) && branchId > 0 ? getBranchForEdit(branchId) : null,
    getChainOptions(),
  ]);
  if (!branch) {
    return (
      <p className="rounded-2xl bg-surface2 p-5 text-sm font-semibold text-muted">
        Esa farmacia no existe.{" "}
        <Link href="/admin/llamadas" className="underline">
          Volver
        </Link>
      </p>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="rounded-[2rem] bg-surface p-5 shadow-soft sm:p-6">
        <div className="eyebrow">{branch.chainName}</div>
        <h2 className="font-display text-2xl font-extrabold tracking-tight">
          Editar {branch.name}
        </h2>
        <p className="mt-1 text-sm text-muted">
          El WhatsApp se cambia en su{" "}
          <Link href={`/admin/llamadas?sucursal=${branch.id}`} className="font-bold underline">
            ficha de llamadas
          </Link>{" "}
          y el punto del mapa en{" "}
          <Link
            href={`/admin/sucursales?cadena=${branch.chainId}&sucursal=${branch.id}`}
            className="font-bold underline"
          >
            Sucursales
          </Link>
          .
        </p>
      </div>
      <EditBranchForm branch={branch} chains={chains} />
    </div>
  );
}
