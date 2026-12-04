import "server-only";
import { z } from "zod";

/** Variables de entorno del servidor, validadas una sola vez al arrancar. */
const schema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default("MyFarma <no-reply@myfarma.local>"),
  /** Correos que quedan como ADMIN al entrar, separados por coma. */
  ADMIN_EMAILS: z.string().optional(),
  /** Lo usa Auth.js; aquí además firma los enlaces de baja de las alertas. */
  AUTH_SECRET: z.string().optional(),
  /** Sin estas dos, el botón de Google no aparece (desarrollo y CI sin credenciales). */
  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),
  /** Fotos de reportes (F2b). Sin estas, el paso de foto no aparece. */
  R2_ACCOUNT_ID: z.string().optional(),
  R2_PHOTOS_ACCESS_KEY_ID: z.string().optional(),
  R2_PHOTOS_SECRET_ACCESS_KEY: z.string().optional(),
  R2_UPLOADS_BUCKET: z.string().default("myfarma-uploads"),
  R2_PHOTOS_BUCKET: z.string().default("myfarma-photos"),
  PHOTOS_PUBLIC_URL: z.url().default("https://img.myfarma.net"),
  /** Secreto compartido entre el worker y la app (POST /api/internal/revalidate). */
  INTERNAL_SECRET: z.string().min(16).optional(),
  /** URL pública del sitio, para los enlaces de los correos y las notificaciones. */
  PUBLIC_URL: z.url().default("https://myfarma.net"),
  /** Web Push (F3). Sin estas, el canal "Celular" no aparece. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:hola@myfarma.net"),
  /** "1": el worker sincroniza la existencia con la tienda en línea de Super Xtra (07:00 y 15:00). */
  XTRA_SYNC: z.enum(["0", "1"]).default("0"),
  /**
   * Bot de WhatsApp para farmacias (Cloud API de Meta). Sin token ni número, no se envía nada
   * y el webhook responde 404. Ver src/lib/whatsapp.ts.
   */
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  /** Secreto de la app de Meta: firma cada llamada al webhook (X-Hub-Signature-256). */
  WHATSAPP_APP_SECRET: z.string().optional(),
  /** Texto que inventamos y pegamos en Meta al configurar el webhook. */
  WHATSAPP_VERIFY_TOKEN: z.string().min(16).optional(),
  /** Nombre de la plantilla semanal aprobada por Meta. */
  WHATSAPP_TEMPLATE: z.string().default("myfarma_existencia"),
  /** Plantilla del aviso de una alerta pedida por WhatsApp («Avísame cuando haya»). */
  WHATSAPP_ALERT_TEMPLATE: z.string().default("myfarma_alerta"),
  WHATSAPP_API_VERSION: z.string().default("v23.0"),
  /** Solo para pruebas locales (un servidor que se hace pasar por Meta). */
  WHATSAPP_API_BASE: z.url().default("https://graph.facebook.com"),
  /** "1": el worker manda el WhatsApp semanal (lunes 9:00) a las farmacias que aceptaron. */
  WHATSAPP_WEEKLY: z.enum(["0", "1"]).default("0"),
  /** Dónde el worker encuentra la app (red interna de Docker en producción). */
  APP_INTERNAL_URL: z.url().default("http://localhost:3000"),
});

export const env = schema.parse(process.env);
