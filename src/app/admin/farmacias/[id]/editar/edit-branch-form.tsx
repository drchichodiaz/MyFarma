"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { updateBranchAction, type BranchEditState } from "../../../actions";

export function EditBranchForm({
  branch,
  chains,
}: {
  branch: {
    id: number;
    name: string;
    address: string;
    phone: string | null;
    hours: string | null;
    chainId: number;
    chainName: string;
    ownChain: boolean;
  };
  chains: { id: number; name: string; branches: number }[];
}) {
  const [state, dispatch, saving] = useActionState<BranchEditState, FormData>(updateBranchAction, {
    status: "idle",
  });
  const [chainId, setChainId] = useState(String(branch.chainId));
  /** El nombre de la farmacia se edita solo si es independiente y sigue en su propia cadena. */
  const canRename = branch.ownChain && chainId === String(branch.chainId);

  // Envío a mano: si vuelve con un error, React no vacía lo que se escribió.
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => dispatch(data));
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-[1.6rem] bg-surface p-5 shadow-soft"
    >
      <input type="hidden" name="branchId" value={branch.id} />
      <label className="flex flex-col gap-1.5 text-sm font-extrabold">
        Cadena
        <select
          name="chainId"
          value={chainId}
          onChange={(e) => setChainId(e.target.value)}
          className="input py-3"
        >
          {chains.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.branches})
            </option>
          ))}
        </select>
        {branch.ownChain && !canRename && (
          <span className="text-xs font-normal text-muted">
            Al pasarla a otra cadena, «{branch.chainName}» deja de existir.
          </span>
        )}
      </label>
      {canRename && (
        <label className="flex flex-col gap-1.5 text-sm font-extrabold">
          Nombre de la farmacia
          <input
            name="chainName"
            required
            minLength={3}
            maxLength={60}
            defaultValue={branch.chainName}
            autoComplete="off"
            className="input py-3"
          />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-extrabold">
        Sucursal o barrio
        <input
          name="name"
          required
          minLength={2}
          maxLength={80}
          defaultValue={branch.name}
          autoComplete="off"
          className="input py-3"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-extrabold">
        Dirección
        <input
          name="address"
          required
          minLength={3}
          maxLength={200}
          defaultValue={branch.address}
          autoComplete="off"
          className="input py-3"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-extrabold">
          Teléfono
          <input
            name="phone"
            defaultValue={branch.phone ?? ""}
            inputMode="tel"
            autoComplete="off"
            placeholder="223-4567"
            className="input py-3 font-mono"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-extrabold">
          Horario
          <input
            name="hours"
            maxLength={120}
            defaultValue={branch.hours ?? ""}
            autoComplete="off"
            placeholder="Lun–Sáb 8:00–20:00"
            className="input py-3"
          />
        </label>
      </div>

      {state.status === "error" && (
        <p role="alert" className="rounded-2xl bg-bad/10 p-4 text-sm font-semibold text-bad">
          {state.message}
        </p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
          {saving ? "Guardando…" : "Guardar cambios"}
        </button>
        <Link
          href={`/admin/llamadas?sucursal=${branch.id}`}
          className="btn-ghost flex-1 justify-center"
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}
