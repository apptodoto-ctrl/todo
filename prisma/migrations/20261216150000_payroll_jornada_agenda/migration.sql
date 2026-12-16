-- Pago por inasistencia, tarifa por jornada y agenda diaria por correo
ALTER TABLE "CenterMember" ADD COLUMN "noShowValue" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CenterMember" ADD COLUMN "agendaDigest" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "CenterMember" ADD COLUMN "lastAgendaSentOn" TEXT NOT NULL DEFAULT '';
