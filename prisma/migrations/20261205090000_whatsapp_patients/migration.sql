-- Pacientes por WhatsApp: «Avísame cuando haya» sin cuenta, con su número como dueño de la alerta.
ALTER TYPE "Channel" ADD VALUE 'WHATSAPP';

ALTER TABLE "alerts" ALTER COLUMN "user_id" DROP NOT NULL,
  ADD COLUMN "whatsapp" TEXT;

-- Toda alerta tiene dueño: una cuenta o un WhatsApp.
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_owner_check"
  CHECK ("user_id" IS NOT NULL OR "whatsapp" IS NOT NULL);

-- Una alerta por número y medicamento (pedir «Avísame» dos veces no duplica).
CREATE UNIQUE INDEX "alerts_whatsapp_medication_id_key" ON "alerts"("whatsapp", "medication_id");
