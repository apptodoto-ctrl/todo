import { prisma } from "@/lib/db";
import type { Scope } from "@/lib/center";

/**
 * Especialistas adicionales de un paciente: solo en un Centro, solo la
 * Administradora las asigna, y tienen que estar activas en el equipo.
 */
export async function extraTherapistsFor(
  scope: Scope,
  raw: unknown,
  therapistEmail: string
): Promise<{ list: string[] } | { error: string }> {
  if (!Array.isArray(raw) || raw.length === 0) return { list: [] };
  if (!scope.centerId || !scope.isAdmin) return { list: [] };
  const emails = Array.from(new Set(raw.map((e) => String(e).trim().toLowerCase()).filter((e) => e && e !== therapistEmail)));
  if (emails.length === 0) return { list: [] };
  const activas = await prisma.centerMember.findMany({
    where: { centerId: scope.centerId, userEmail: { in: emails }, active: true },
    select: { userEmail: true },
  });
  const ok = new Set(activas.map((m) => m.userEmail));
  const fuera = emails.filter((e) => !ok.has(e));
  if (fuera.length) return { error: `No están activas en el Centro: ${fuera.join(", ")}` };
  return { list: emails };
}
