import "server-only";
import type { ReportSource } from "@/lib/people";
import { connection } from "next/server";
import { Prisma, type PhotoStatus, type Role } from "@/generated/prisma/client";
import type { Status } from "@/lib/status";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import { slugify } from "@/lib/branch-import";
import {
  branchSlugBase,
  chainColor,
  isShortMapsLink,
  uniqueSlug,
  type BranchEdit,
  type NewBranch,
} from "@/lib/new-branch";
import { recomputeAvailability } from "./reports";

/**
 * Moderación. Sin "use cache" a propósito: el panel tiene que mostrar el estado real
 * de este momento, y lo usan muy pocas personas.
 */

/** El usuario actual si es admin; si no, null. */
export async function requireAdmin() {
  const user = await currentUser();
  return user?.role === "ADMIN" ? user : null;
}

export async function adminStats() {
  await connection();
  const [row] = await db.$queryRaw<
    {
      reportsToday: number;
      reportsWeek: number;
      usersWeek: number;
      activeAlerts: number;
      pendingPhotos: number;
      hidden: number;
      blocked: number;
    }[]
  >`
    SELECT
      (SELECT COUNT(*)::int FROM reports WHERE created_at > now() - interval '1 day') AS "reportsToday",
      (SELECT COUNT(*)::int FROM reports WHERE created_at > now() - interval '7 days') AS "reportsWeek",
      (SELECT COUNT(*)::int FROM users WHERE created_at > now() - interval '7 days') AS "usersWeek",
      (SELECT COUNT(*)::int FROM alerts WHERE active) AS "activeAlerts",
      (SELECT COUNT(*)::int FROM reports WHERE photo_status = 'PENDING') AS "pendingPhotos",
      (SELECT COUNT(*)::int FROM reports WHERE hidden) AS hidden,
      (SELECT COUNT(*)::int FROM users WHERE blocked_at IS NOT NULL) AS blocked`;
  return row!;
}

export type AdminReport = {
  id: string;
  createdAt: Date;
  status: Status;
  priceCents: number | null;
  hidden: boolean;
  photoStatus: PhotoStatus | null;
  photoKey: string | null;
  photoWidth: number | null;
  photoHeight: number | null;
  userId: string | null;
  source: ReportSource;
  userName: string | null;
  userEmail: string | null;
  userBlocked: boolean;
  medSlug: string;
  medName: string;
  strength: string;
  branchSlug: string;
  branchLabel: string;
  confirmations: number;
  disagreements: number;
};

export type ReportFilter = "todos" | "fotos" | "ocultos";

/** Reportes más recientes, paginados por cursor (fecha + id). Una consulta. */
export async function listReports(filter: ReportFilter, cursor?: string, take = 30) {
  await connection();
  const [cAt, cId] = cursor ? decodeCursor(cursor) : [null, null];
  const rows = await db.$queryRaw<AdminReport[]>`
    SELECT r.id, r.created_at AS "createdAt", r.status, r.price_cents AS "priceCents", r.hidden, r.source,
           r.photo_status AS "photoStatus", r.photo_key AS "photoKey",
           r.photo_width AS "photoWidth", r.photo_height AS "photoHeight",
           u.id AS "userId", u.name AS "userName", u.email AS "userEmail",
           (u.blocked_at IS NOT NULL) AS "userBlocked",
           m.slug AS "medSlug", m.active_ingredient AS "medName", m.strength,
           b.slug AS "branchSlug", c.name || ' ' || b.name AS "branchLabel",
           (SELECT COUNT(*)::int FROM confirmations k WHERE k.report_id = r.id AND k.agrees) AS confirmations,
           (SELECT COUNT(*)::int FROM confirmations k WHERE k.report_id = r.id AND NOT k.agrees) AS disagreements
    FROM reports r
    JOIN medications m ON m.id = r.medication_id
    JOIN branches b ON b.id = r.branch_id
    JOIN chains c ON c.id = b.chain_id
    LEFT JOIN users u ON u.id = r.user_id
    WHERE (${filter} <> 'fotos' OR r.photo_status IS NOT NULL)
      AND (${filter} <> 'ocultos' OR r.hidden OR r.photo_status = 'HIDDEN')
      AND (${cAt}::timestamp IS NULL OR (r.created_at, r.id) < (${cAt}::timestamp, ${cId}))
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT ${take + 1}`;
  const more = rows.length > take;
  const page = rows.slice(0, take);
  const last = page.at(-1);
  return { reports: page, nextCursor: more && last ? encodeCursor(last.createdAt, last.id) : null };
}

/** Oculta o vuelve a mostrar un reporte y recalcula el estado de esa sucursal. */
export async function setReportHidden(reportId: string, hidden: boolean) {
  return db.$transaction(async (tx) => {
    const r = await tx.report.update({
      where: { id: reportId },
      data: { hidden },
      select: { branchId: true, medicationId: true, userId: true },
    });
    await recomputeAvailability(tx, r.branchId, r.medicationId);
    return r;
  });
}

export type AdminUser = {
  id: string;
  name: string | null;
  email: string | null;
  role: Role;
  blockedAt: Date | null;
  createdAt: Date;
  reports: number;
  hiddenReports: number;
  alerts: number;
};

export async function listUsers(q: string, cursor?: string, take = 30) {
  await connection();
  const like = `%${q.trim().toLowerCase()}%`;
  const [cAt, cId] = cursor ? decodeCursor(cursor) : [null, null];
  const rows = await db.$queryRaw<AdminUser[]>`
    SELECT u.id, u.name, u.email, u.role, u.blocked_at AS "blockedAt", u.created_at AS "createdAt",
           (SELECT COUNT(*)::int FROM reports r WHERE r.user_id = u.id) AS reports,
           (SELECT COUNT(*)::int FROM reports r WHERE r.user_id = u.id AND r.hidden) AS "hiddenReports",
           (SELECT COUNT(*)::int FROM alerts a WHERE a.user_id = u.id) AS alerts
    FROM users u
    WHERE (${q.trim()} = '' OR lower(coalesce(u.email, '')) LIKE ${like} OR lower(coalesce(u.name, '')) LIKE ${like})
      AND (${cAt}::timestamp IS NULL OR (u.created_at, u.id) < (${cAt}::timestamp, ${cId}))
    ORDER BY u.created_at DESC, u.id DESC
    LIMIT ${take + 1}`;
  const more = rows.length > take;
  const page = rows.slice(0, take);
  const last = page.at(-1);
  return { users: page, nextCursor: more && last ? encodeCursor(last.createdAt, last.id) : null };
}

/**
 * Bloquea o desbloquea. Al bloquear se pueden ocultar todos sus reportes de una vez;
 * se recalcula cada sucursal afectada. Devuelve los medicamentos tocados (para el caché).
 */
export async function setUserBlocked(userId: string, blocked: boolean, hideReports: boolean) {
  return db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { blockedAt: blocked ? new Date() : null },
    });
    if (!blocked || !hideReports) return [] as number[];
    const pairs = await tx.report.findMany({
      where: { userId, hidden: false },
      select: { branchId: true, medicationId: true },
      distinct: ["branchId", "medicationId"],
    });
    await tx.report.updateMany({ where: { userId }, data: { hidden: true } });
    for (const p of pairs) await recomputeAvailability(tx, p.branchId, p.medicationId);
    return [...new Set(pairs.map((p) => p.medicationId))];
  });
}

function encodeCursor(at: Date, id: string) {
  return Buffer.from(`${new Date(at).toISOString()}|${id}`).toString("base64url");
}
function decodeCursor(cursor: string): [string | null, string | null] {
  const [at, id] = Buffer.from(cursor, "base64url").toString().split("|");
  return at && id && !Number.isNaN(Date.parse(at)) ? [at, id] : [null, null];
}

/** Carga rápida: medicamentos y cadenas (con cuántas sucursales tiene cada una). */
export async function getCallOptions() {
  await connection();
  const [medications, chains] = await Promise.all([
    db.medication.findMany({
      select: { id: true, activeIngredient: true, strength: true, form: true },
      orderBy: [{ scarceInCss: "desc" }, { activeIngredient: "asc" }, { strength: "asc" }],
    }),
    db.chain.findMany({
      select: { id: true, name: true, _count: { select: { branches: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    medications,
    chains: chains.map(({ _count, ...c }) => ({ ...c, branches: _count.branches })),
  };
}

export type CallSheetRow = {
  id: number;
  name: string;
  address: string;
  phone: string | null;
  status: Status | null;
  confirmedAt: Date | null;
};

/** Sucursales de una cadena con el estado actual de un medicamento (una consulta). */
export async function getCallSheet(chainId: number, medicationId: number) {
  await connection();
  return db.$queryRaw<CallSheetRow[]>`
    SELECT b.id, b.name, b.address, b.phone, a.status, a.confirmed_at AS "confirmedAt"
    FROM branches b
    LEFT JOIN availability a ON a.branch_id = b.id AND a.medication_id = ${medicationId}
    WHERE b.chain_id = ${chainId}
    ORDER BY b.name`;
}

export type CallQueueBranch = {
  id: number;
  name: string;
  address: string;
  phone: string | null;
  chainName: string;
  lastCalledAt: Date | null;
  /** Aceptó el WhatsApp semanal y no pidió dejar de recibirlo. */
  whatsappOn: boolean;
};

/** Cada cuánto se vuelve a llamar a una sucursal: después de esto su dato ya se considera viejo. */
export const RECALL_DAYS = 14;

/** Cuántas sucursales se listan como máximo al buscar por nombre o cadena. */
export const CALL_SEARCH_LIMIT = 60;

/**
 * Lista de llamadas (/admin/llamadas). Sin filtros: las sucursales con teléfono que hace más
 * tiempo nadie llama (las nunca llamadas primero), alternando cadenas para no llamar 10 veces a
 * la misma. Con filtros (nombre y/o cadena): cualquier sucursal que coincida, tenga o no
 * teléfono, para poder anotar su WhatsApp. Más el progreso: cuántas se llamaron en los
 * últimos RECALL_DAYS días, y las cadenas para el filtro.
 */
export async function getCallQueue({
  q = "",
  chainId = 0,
  size = 10,
}: { q?: string; chainId?: number; size?: number } = {}) {
  await connection();
  const term = q.trim();
  const filtered = Boolean(term || chainId);
  // Coincide en cualquier parte del nombre o la dirección; % y _ se buscan tal cual.
  const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  const where = filtered
    ? Prisma.sql`WHERE TRUE
        ${chainId ? Prisma.sql`AND b.chain_id = ${chainId}` : Prisma.empty}
        ${
          term
            ? Prisma.sql`AND unaccent(lower(b.name || ' ' || b.address)) LIKE unaccent(lower(${pattern}))`
            : Prisma.empty
        }`
    : Prisma.sql`WHERE b.phone IS NOT NULL AND b.phone <> ''`;
  const order = filtered
    ? Prisma.sql`ORDER BY c.name, b.name`
    : Prisma.sql`ORDER BY b.last_called_at ASC NULLS FIRST,
               row_number() OVER (PARTITION BY b.chain_id ORDER BY b.verified DESC, b.id),
               b.id`;
  const [queue, [progress], whatsapp, chains] = await Promise.all([
    db.$queryRaw<CallQueueBranch[]>`
      SELECT b.id, b.name, b.address, b.phone, c.name AS "chainName",
             b.last_called_at AS "lastCalledAt",
             (b.whatsapp_opt_in_at IS NOT NULL AND b.whatsapp_opt_out_at IS NULL) AS "whatsappOn"
      FROM branches b JOIN chains c ON c.id = b.chain_id
      ${where}
      ${order}
      LIMIT ${filtered ? CALL_SEARCH_LIMIT : size}`,
    db.$queryRaw<{ total: number; recent: number }[]>`
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (
               WHERE last_called_at > now() - make_interval(days => ${RECALL_DAYS})
             )::int AS recent
      FROM branches WHERE phone IS NOT NULL AND phone <> ''`,
    db.branch.count({ where: { whatsappOptInAt: { not: null }, whatsappOptOutAt: null } }),
    db.$queryRaw<{ id: number; name: string; branches: number }[]>`
      SELECT c.id, c.name, COUNT(b.id)::int AS branches
      FROM chains c JOIN branches b ON b.chain_id = c.id
      GROUP BY c.id ORDER BY c.name`,
  ]);
  return { queue, progress, whatsapp, chains, filtered };
}

export type BranchCallMed = {
  id: number;
  activeIngredient: string;
  strength: string;
  form: string;
  scarceInCss: boolean;
  status: Status | null;
  priceCents: number | null;
  confirmedAt: Date | null;
};

/** Una sucursal para llamar y todos los medicamentos con su estado ahí (los escasos primero). */
export async function getBranchCall(branchId: number) {
  await connection();
  const [branch, meds] = await Promise.all([
    db.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        hours: true,
        lastCalledAt: true,
        whatsapp: true,
        whatsappOptInAt: true,
        whatsappOptOutAt: true,
        chain: { select: { id: true, name: true } },
      },
    }),
    db.$queryRaw<BranchCallMed[]>`
      SELECT m.id, m.active_ingredient AS "activeIngredient", m.strength, m.form,
             m.scarce_in_css AS "scarceInCss", a.status, a.price_cents AS "priceCents",
             a.confirmed_at AS "confirmedAt"
      FROM medications m
      LEFT JOIN availability a ON a.medication_id = m.id AND a.branch_id = ${branchId}
      ORDER BY m.scarce_in_css DESC, m.active_ingredient, m.strength`,
  ]);
  return branch ? { branch, meds } : null;
}

export type PinBranch = {
  id: number;
  slug: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  placeId: string | null;
  coordsCheckedAt: Date | null;
};

/** Cadenas con cuántas sucursales tienen el punto revisado. Para /admin/sucursales. */
export async function getPinChains() {
  await connection();
  return db.$queryRaw<{ id: number; name: string; total: number; checked: number }[]>`
    SELECT c.id, c.name, COUNT(b.id)::int AS total, COUNT(b.coords_checked_at)::int AS checked
    FROM chains c JOIN branches b ON b.chain_id = c.id
    GROUP BY c.id ORDER BY c.name`;
}

/** Sucursales de una cadena con su punto actual; primero las que faltan por revisar. */
export async function getPinBranches(chainId: number) {
  await connection();
  return db.branch.findMany({
    where: { chainId },
    select: {
      id: true,
      slug: true,
      name: true,
      address: true,
      lat: true,
      lng: true,
      placeId: true,
      coordsCheckedAt: true,
    },
    orderBy: [{ coordsCheckedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
  }) satisfies Promise<PinBranch[]>;
}

/**
 * Guarda el punto que marcó un admin y lo deja como revisado (el seed ya no lo pisa).
 * El trigger de la tabla recalcula `location` desde lat/lng.
 */
export async function setBranchCoords(branchId: number, point: { lat: number; lng: number }) {
  return db.branch.update({
    where: { id: branchId },
    data: { ...point, coordsCheckedAt: new Date() },
    select: { id: true, chainId: true },
  });
}

/**
 * Guarda el WhatsApp de una sucursal y si aceptó el mensaje semanal. Volver a aceptar borra una
 * baja anterior; quitar el número lo borra todo.
 */
export async function setBranchWhatsapp(
  branchId: number,
  whatsapp: string | null,
  optIn: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (whatsapp) {
    const other = await db.branch.findFirst({
      where: { whatsapp, id: { not: branchId } },
      select: { name: true, chain: { select: { name: true } } },
    });
    if (other) {
      return { ok: false, error: `Ese número ya es de ${other.chain.name} ${other.name}.` };
    }
  }
  const current = await db.branch.findUnique({
    where: { id: branchId },
    select: { whatsapp: true, whatsappOptInAt: true },
  });
  if (!current) return { ok: false, error: "Esa sucursal no existe." };
  const sameNumber = current.whatsapp === whatsapp;
  await db.branch.update({
    where: { id: branchId },
    data: {
      whatsapp,
      whatsappOptInAt:
        whatsapp && optIn ? (sameNumber && current.whatsappOptInAt) || new Date() : null,
      ...(optIn || !whatsapp ? { whatsappOptOutAt: null } : {}),
    },
  });
  return { ok: true };
}

/** Cadenas para el selector de «Agregar farmacia», con cuántas sucursales tienen. */
export async function getChainOptions() {
  await connection();
  return db.$queryRaw<{ id: number; name: string; branches: number }[]>`
    SELECT c.id, c.name, COUNT(b.id)::int AS branches
    FROM chains c LEFT JOIN branches b ON b.chain_id = c.id
    GROUP BY c.id ORDER BY c.name`;
}

export type NearbyBranch = { id: number; name: string; chainName: string; meters: number };

/** Sucursales a menos de `meters` de un punto (para avisar de un posible duplicado). */
export async function nearbyBranches(point: { lat: number; lng: number }, meters: number) {
  return db.$queryRaw<NearbyBranch[]>`
    WITH here AS (
      SELECT ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography AS g
    )
    SELECT b.id, b.name, c.name AS "chainName",
           ROUND(ST_Distance(b.location, here.g))::int AS meters
    FROM branches b JOIN chains c ON c.id = b.chain_id, here
    WHERE ST_DWithin(b.location, here.g, ${meters})
    ORDER BY meters
    LIMIT 5`;
}

/**
 * Crea una sucursal que un admin visitó (y su cadena, si es una farmacia independiente).
 * Queda verificada y con el punto revisado; el trigger de la tabla llena `location`.
 */
export async function createBranch(
  b: NewBranch,
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  if (b.whatsapp) {
    const other = await db.branch.findFirst({
      where: { whatsapp: b.whatsapp },
      select: { name: true, chain: { select: { name: true } } },
    });
    if (other)
      return { ok: false, error: `Ese WhatsApp ya es de ${other.chain.name} ${other.name}.` };
  }
  try {
    const id = await db.$transaction(async (tx) => {
      let chain: { id: number; slug: string };
      if (b.chainId) {
        const found = await tx.chain.findUnique({
          where: { id: b.chainId },
          select: { id: true, slug: true },
        });
        if (!found) throw new UserError("Esa cadena no existe.");
        chain = found;
      } else {
        const base = slugify(b.chainName!);
        const taken = await tx.chain.findMany({
          where: { slug: { startsWith: base } },
          select: { slug: true },
        });
        const slug = uniqueSlug(
          base,
          taken.map((c) => c.slug),
        );
        chain = await tx.chain.create({
          data: { slug, name: b.chainName!, color: chainColor(slug) },
          select: { id: true, slug: true },
        });
      }
      const base = branchSlugBase(chain.slug, b.name);
      const taken = await tx.branch.findMany({
        where: { slug: { startsWith: base } },
        select: { slug: true },
      });
      const now = new Date();
      const branch = await tx.branch.create({
        data: {
          slug: uniqueSlug(
            base,
            taken.map((r) => r.slug),
          ),
          chainId: chain.id,
          name: b.name,
          address: b.address,
          phone: b.phone,
          hours: b.hours,
          lat: b.lat,
          lng: b.lng,
          verified: true,
          coordsCheckedAt: now,
          whatsapp: b.whatsapp,
          whatsappOptInAt: b.whatsapp && b.optIn ? now : null,
        },
        select: { id: true },
      });
      return branch.id;
    });
    return { ok: true, id };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Error con un mensaje para mostrar al admin (cancela la transacción). */
class UserError extends Error {}

/**
 * Sigue un enlace corto de compartir de Google Maps (maps.app.goo.gl) hasta el enlace largo,
 * que sí trae el punto. Solo esos dominios, sin seguir redirecciones a ciegas.
 */
export async function resolveShortMapsLink(link: string): Promise<string | null> {
  let url = link.trim();
  for (let hop = 0; hop < 3 && isShortMapsLink(url); hop++) {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
    const next = res.headers.get("location");
    if (!next) return null;
    url = new URL(next, url).toString();
  }
  return isShortMapsLink(url) ? null : url;
}

/** Una sucursal con lo que se puede editar en «Editar datos». */
export async function getBranchForEdit(branchId: number) {
  await connection();
  const branch = await db.branch.findUnique({
    where: { id: branchId },
    select: {
      id: true,
      name: true,
      address: true,
      phone: true,
      hours: true,
      chain: { select: { id: true, name: true, _count: { select: { branches: true } } } },
    },
  });
  if (!branch) return null;
  const { chain, ...rest } = branch;
  return {
    ...rest,
    chainId: chain.id,
    chainName: chain.name,
    /** La cadena es solo de esta sucursal (una independiente): se puede cambiar su nombre. */
    ownChain: chain._count.branches === 1,
  };
}

/**
 * Guarda «Editar datos». El slug no cambia (los enlaces siguen sirviendo). El nombre de la cadena
 * solo se cambia si la cadena es de esta sucursal sola; si la sucursal pasa a otra cadena y la
 * anterior queda vacía, la anterior se borra.
 */
export async function updateBranch(
  e: BranchEdit,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await db.$transaction(async (tx) => {
      const current = await tx.branch.findUnique({
        where: { id: e.branchId },
        select: { chainId: true },
      });
      if (!current) throw new UserError("Esa sucursal no existe.");
      const moved = current.chainId !== e.chainId;
      if (
        moved &&
        !(await tx.chain.findUnique({ where: { id: e.chainId }, select: { id: true } }))
      ) {
        throw new UserError("Esa cadena no existe.");
      }

      await tx.branch.update({
        where: { id: e.branchId },
        data: {
          chainId: e.chainId,
          name: e.name,
          address: e.address,
          phone: e.phone,
          hours: e.hours,
        },
      });

      if (!moved && e.chainName) {
        const count = await tx.branch.count({ where: { chainId: e.chainId } });
        if (count === 1) {
          await tx.chain.update({ where: { id: e.chainId }, data: { name: e.chainName } });
        }
      }
      if (moved && (await tx.branch.count({ where: { chainId: current.chainId } })) === 0) {
        await tx.chain.delete({ where: { id: current.chainId } });
      }
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    throw error;
  }
}
