import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { unauthorized } from "@/lib/apiAuth";
import { getScope, patientScope } from "@/lib/center";

/**
 * Secuencia del día: para mis pacientes, las citas que tienen ese día con
 * otras terapeutas del Centro (hora y con quién). Nada más: ni valor ni notas.
 */
export async function GET(req: NextRequest) {
  const scope = await getScope();
  if (!scope) return unauthorized();
  if (!scope.centerId) return NextResponse.json([]);
  const date = req.nextUrl.searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json([]);

  const mios = await prisma.patient.findMany({ where: patientScope(scope), select: { id: true } });
  if (mios.length === 0) return NextResponse.json([]);
  const [citas, miembros] = await Promise.all([
    prisma.appointment.findMany({
      where: { centerId: scope.centerId, date, status: { not: "cancelada" }, patientId: { in: mios.map((p) => p.id) }, createdBy: { not: scope.email } },
      select: { id: true, patientId: true, time: true, type: true, createdBy: true },
      orderBy: { time: "asc" },
    }),
    prisma.centerMember.findMany({ where: { centerId: scope.centerId }, select: { userEmail: true, name: true, specialties: true } }),
  ]);
  const nombre = new Map(miembros.map((m) => [m.userEmail, { name: m.name || m.userEmail, specialty: m.specialties[0] ?? "" }]));
  return NextResponse.json(citas.map((c) => ({ id: c.id, patientId: c.patientId, time: c.time, type: c.type, therapist: nombre.get(c.createdBy)?.name ?? c.createdBy, specialty: nombre.get(c.createdBy)?.specialty ?? "" })));
}
