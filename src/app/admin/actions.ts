"use server";

import { refresh as refreshRouter, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import {
  getPinBranches,
  requireAdmin,
  setBranchCoords,
  setBranchWhatsapp,
  setReportHidden,
  setUserBlocked,
} from "@/server/services/admin";
import { TAGS } from "@/server/services/catalog";
import {
  createBranchCallReports,
  createCallReports,
  hidePhoto,
  markBranchCalled,
} from "@/server/services/reports";
import { parseBranchCall, parseCallSheet, summarizeCall } from "@/lib/call-sheet";
import { branchPoint } from "@/lib/geo";
import { panamaWhatsapp } from "@/lib/whatsapp";
import { enqueueWhatsapp } from "@/server/queue";

function refresh(medicationIds: number[], userId?: string | null) {
  for (const id of new Set(medicationIds)) updateTag(TAGS.availability(id));
  updateTag(TAGS.overview);
  updateTag(TAGS.reports);
  if (userId) updateTag(TAGS.userReports(userId));
}

export async function setReportHiddenAction(form: FormData) {
  if (!(await requireAdmin())) return;
  const r = await setReportHidden(String(form.get("reportId")), form.get("hidden") === "1");
  refresh([r.medicationId], r.userId);
}

export async function hideReportPhotoAction(form: FormData) {
  if (!(await requireAdmin())) return;
  const r = await hidePhoto(String(form.get("reportId")));
  if (r) refresh([r.medicationId], r.userId);
}

export async function setUserBlockedAction(form: FormData) {
  const admin = await requireAdmin();
  const userId = String(form.get("userId"));
  if (!admin || userId === admin.id) return; // nadie se bloquea a sí mismo
  const meds = await setUserBlocked(
    userId,
    form.get("blocked") === "1",
    form.get("hideReports") === "1",
  );
  refresh(meds, userId);
}

export type CallSheetState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "saved"; message: string; at: number };

/** Carga rápida: guarda lo que el equipo averiguó llamando a la cadena. */
export async function saveCallSheetAction(
  _prev: CallSheetState,
  form: FormData,
): Promise<CallSheetState> {
  const admin = await requireAdmin();
  if (!admin) return { status: "error", message: "Solo un admin puede cargar reportes." };
  const parsed = parseCallSheet(form.entries());
  if (!parsed.ok) return { status: "error", message: parsed.error };

  const result = await createCallReports(admin.id, parsed.data);
  if (!result.ok) return { status: "error", message: result.error };

  refresh([parsed.data.medicationId], admin.id);
  const alerts = result.alerts ? ` Se revisan alertas por ${result.alerts} con existencia.` : "";
  return {
    status: "saved",
    message: `Guardados ${result.saved} reportes: ${summarizeCall(parsed.data.entries)}.${alerts}`,
    at: Date.now(),
  };
}

/**
 * Lista de llamadas: guarda lo que dijo una sucursal y vuelve a la lista, que ya muestra la
 * siguiente (la recién llamada pasa al final).
 */
export async function saveBranchCallAction(
  _prev: CallSheetState,
  form: FormData,
): Promise<CallSheetState> {
  const admin = await requireAdmin();
  if (!admin) return { status: "error", message: "Solo un admin puede cargar reportes." };
  const parsed = parseBranchCall(form.entries());
  if (!parsed.ok) return { status: "error", message: parsed.error };

  const result = await createBranchCallReports(admin.id, parsed.data);
  if (!result.ok) return { status: "error", message: result.error };

  refresh(
    parsed.data.entries.map((e) => e.medicationId),
    admin.id,
  );
  redirect(`/admin/llamadas?guardados=${result.saved}`);
}

/** «No contestó»: la sucursal pasa al final de la lista sin crear reportes. */
export async function skipBranchCallAction(form: FormData) {
  if (!(await requireAdmin())) return;
  const branchId = Number(form.get("branchId"));
  if (!Number.isInteger(branchId) || branchId <= 0) return;
  await markBranchCalled(branchId);
  redirect("/admin/llamadas?salto=1");
}

/**
 * Guarda el punto de una sucursal (lo marcado en /admin/sucursales) y pasa a la siguiente
 * de la cadena que falta revisar. Las distancias y el mapa de resultados se leen de la caché
 * de disponibilidad, por eso se invalida toda.
 */
export async function setBranchCoordsAction(form: FormData) {
  if (!(await requireAdmin())) return;
  const branchId = Number(form.get("branchId"));
  const point = branchPoint(form.get("lat"), form.get("lng"));
  if (!Number.isInteger(branchId) || !point) return;

  const { chainId } = await setBranchCoords(branchId, point);
  updateTag(TAGS.catalog);
  updateTag(TAGS.availabilityAll);

  const next = (await getPinBranches(chainId)).find((b) => !b.coordsCheckedAt);
  redirect(
    `/admin/sucursales?cadena=${chainId}${next ? `&sucursal=${next.id}` : `&sucursal=${branchId}&listo=1`}`,
  );
}

export type WhatsappState =
  { status: "idle" | "saved" | "sent" } | { status: "error"; message: string };

/** WhatsApp de una sucursal (en /admin/llamadas): número y si aceptó el mensaje semanal. */
export async function setBranchWhatsappAction(
  _prev: WhatsappState,
  form: FormData,
): Promise<WhatsappState> {
  if (!(await requireAdmin())) return { status: "error", message: "Solo un admin." };
  const branchId = Number(form.get("branchId"));
  const raw = String(form.get("whatsapp") ?? "").trim();
  const whatsapp = raw ? panamaWhatsapp(raw) : null;
  if (raw && !whatsapp) {
    return { status: "error", message: "Debe ser un celular de Panamá (6xxx-xxxx)." };
  }
  if (!Number.isInteger(branchId) || branchId <= 0) {
    return { status: "error", message: "Falta la sucursal." };
  }
  const result = await setBranchWhatsapp(branchId, whatsapp, form.get("optIn") === "on");
  if (!result.ok) return { status: "error", message: result.error };
  refreshRouter();
  return { status: "saved" };
}

/** Manda ahora la invitación a una sucursal que aceptó (para probar o si no la recibió). */
export async function sendWhatsappNowAction(
  _prev: WhatsappState,
  form: FormData,
): Promise<WhatsappState> {
  if (!(await requireAdmin())) return { status: "error", message: "Solo un admin." };
  const branchId = Number(form.get("branchId"));
  if (!Number.isInteger(branchId) || branchId <= 0) {
    return { status: "error", message: "Falta la sucursal." };
  }
  await enqueueWhatsapp({ type: "invite", branchId });
  return { status: "sent" };
}
