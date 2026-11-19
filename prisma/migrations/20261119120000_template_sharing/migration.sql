-- Plantillas compartidas por la Administradora con terapeutas o especialidades
ALTER TABLE "FormTemplate" ADD COLUMN "assignedTo" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "FormTemplate" ADD COLUMN "specialties" TEXT[] DEFAULT ARRAY[]::TEXT[];
