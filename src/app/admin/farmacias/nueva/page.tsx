import type { Metadata } from "next";
import { Suspense } from "react";
import { getChainOptions, requireAdmin } from "@/server/services/admin";
import { whatsappEnabled } from "@/server/whatsapp-api";
import { NoAdmin } from "../../no-admin";
import { NewBranchForm } from "./new-branch-form";

export const metadata: Metadata = { title: "Agregar farmacia" };

/** Agregar una farmacia durante una visita, desde el celular. */
export default function NewBranchPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-[2rem]" />}>
      <NewBranch />
    </Suspense>
  );
}

async function NewBranch() {
  const admin = await requireAdmin();
  if (!admin) return <NoAdmin />;
  const chains = await getChainOptions();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="rounded-[2rem] bg-surface p-5 shadow-soft sm:p-6">
        <h2 className="font-display text-2xl font-extrabold tracking-tight">Agregar farmacia</h2>
        <p className="mt-1 text-sm text-muted">
          Para llenarla en la visita, dentro de la farmacia. Aparece al instante en el mapa y en la
          lista de llamadas. Si aceptan el WhatsApp semanal, la encuesta les llega en segundos.
        </p>
      </div>
      <NewBranchForm chains={chains} canSend={whatsappEnabled} />
    </div>
  );
}
