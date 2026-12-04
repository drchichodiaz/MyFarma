-- AlterEnum
ALTER TYPE "ReportSource" ADD VALUE 'PHARMACY';

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "whatsapp" TEXT,
ADD COLUMN     "whatsapp_opt_in_at" TIMESTAMP(3),
ADD COLUMN     "whatsapp_opt_out_at" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "branches_whatsapp_key" ON "branches"("whatsapp");

