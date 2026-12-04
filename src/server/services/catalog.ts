import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

/** Etiquetas de caché. Los reportes (F2) invalidan `availability:<id>`. */
export const TAGS = {
  catalog: "catalog",
  availability: (medicationId: number) => `availability:${medicationId}`,
  availabilityAll: "availability",
  /** Resumen de "Escaseando hoy" (portada). */
  overview: "availability:overview",
  reports: "reports",
  userReports: (userId: string) => `reports:user:${userId}`,
  userAlerts: (userId: string) => `alerts:user:${userId}`,
} as const;

export type MedicationSummary = {
  id: number;
  slug: string;
  activeIngredient: string;
  strength: string;
  form: string;
  pack: string | null;
  requiresRx: boolean;
  scarceInCss: boolean;
  /** Color de la primera condición (para el cuadro pastel y la caja dibujada). */
  color: string;
  conditionName: string | null;
};

const medicationSelect = {
  id: true,
  slug: true,
  activeIngredient: true,
  strength: true,
  form: true,
  pack: true,
  requiresRx: true,
  scarceInCss: true,
  conditions: {
    select: { condition: { select: { name: true, color: true, sort: true } } },
    orderBy: { condition: { sort: "asc" } },
    take: 1,
  },
} satisfies Prisma.MedicationSelect;

type MedicationRow = Prisma.MedicationGetPayload<{ select: typeof medicationSelect }>;

function toSummary(m: MedicationRow): MedicationSummary {
  const first = m.conditions[0]?.condition;
  return {
    id: m.id,
    slug: m.slug,
    activeIngredient: m.activeIngredient,
    strength: m.strength,
    form: m.form,
    pack: m.pack,
    requiresRx: m.requiresRx,
    scarceInCss: m.scarceInCss,
    color: first?.color ?? "lime",
    conditionName: first?.name ?? null,
  };
}

export async function getConditions() {
  "use cache";
  cacheLife("days");
  cacheTag(TAGS.catalog);
  return db.condition.findMany({
    select: {
      slug: true,
      name: true,
      color: true,
      icon: true,
      medications: {
        select: { medication: { select: { slug: true } } },
        orderBy: { medication: { scarceInCss: "desc" } },
        take: 1,
      },
    },
    orderBy: { sort: "asc" },
  });
}

export async function getConditionWithMedications(slug: string) {
  "use cache";
  cacheLife("days");
  cacheTag(TAGS.catalog);
  const condition = await db.condition.findUnique({
    where: { slug },
    select: {
      name: true,
      color: true,
      icon: true,
      medications: {
        select: { medication: { select: medicationSelect } },
        orderBy: [
          { medication: { scarceInCss: "desc" } },
          { medication: { activeIngredient: "asc" } },
        ],
      },
    },
  });
  if (!condition) return null;
  return { ...condition, medications: condition.medications.map((m) => toSummary(m.medication)) };
}

export async function getMedication(slug: string) {
  "use cache";
  cacheLife("days");
  cacheTag(TAGS.catalog);
  const m = await db.medication.findUnique({ where: { slug }, select: medicationSelect });
  return m ? toSummary(m) : null;
}

export async function getAllMedications() {
  "use cache";
  cacheLife("days");
  cacheTag(TAGS.catalog);
  const rows = await db.medication.findMany({
    select: medicationSelect,
    orderBy: [{ scarceInCss: "desc" }, { activeIngredient: "asc" }, { strength: "asc" }],
  });
  return rows.map(toSummary);
}

// La búsqueda vive en search-core (sin Next) porque también la usa el bot de WhatsApp.
export { searchMedications, type SearchHit } from "@/server/search-core";

export type MedicationAbout = {
  aliases: string[];
  conditions: {
    slug: string;
    name: string;
    /** Los otros medicamentos de la condición (sin el actual). */
    others: { slug: string; activeIngredient: string; strength: string }[];
  }[];
};

/** Lo que va en "Sobre este medicamento": marcas, condiciones y los otros de cada condición. */
export async function getMedicationAbout(slug: string): Promise<MedicationAbout | null> {
  "use cache";
  cacheLife("days");
  cacheTag(TAGS.catalog);
  const m = await db.medication.findUnique({
    where: { slug },
    select: {
      aliases: true,
      conditions: {
        orderBy: { condition: { sort: "asc" } },
        select: {
          condition: {
            select: {
              slug: true,
              name: true,
              medications: {
                where: { medication: { slug: { not: slug } } },
                select: {
                  medication: { select: { slug: true, activeIngredient: true, strength: true } },
                },
                orderBy: { medication: { activeIngredient: "asc" } },
              },
            },
          },
        },
      },
    },
  });
  if (!m) return null;
  return {
    aliases: m.aliases,
    conditions: m.conditions.map(({ condition: c }) => ({
      slug: c.slug,
      name: c.name,
      others: c.medications.map((x) => x.medication),
    })),
  };
}
