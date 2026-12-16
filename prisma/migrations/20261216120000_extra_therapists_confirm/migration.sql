-- Varias especialistas por paciente y confirmación de asistencia desde el correo
ALTER TABLE "Patient" ADD COLUMN "extraTherapists" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Appointment" ADD COLUMN "confirmToken" TEXT NOT NULL DEFAULT '';
