-- Última llamada del equipo a cada sucursal (lista de llamadas en /admin/llamadas).
ALTER TABLE "branches" ADD COLUMN "last_called_at" TIMESTAMP(3);
