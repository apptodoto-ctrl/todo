import { prisma } from "@/lib/db";

export type PayMode = "porcentaje" | "fijo_sesion" | "sueldo" | "jornada";

export const PAY_MODE_LABELS: Record<PayMode, string> = {
  porcentaje: "Porcentaje de cada sesión",
  fijo_sesion: "Monto fijo por sesión",
  sueldo: "Sueldo mensual fijo",
  jornada: "Tarifa por jornada (día trabajado)",
};

export interface TherapistPay {
  email: string;
  name: string;
  payMode: PayMode;
  payValue: number;
  noShowValue: number;
  sessions: number;
  /// Sesiones a las que el paciente no vino (se pagan aparte si hay tarifa de inasistencia)
  noShows: number;
  /// Días con al menos una sesión realizada (para la tarifa por jornada)
  days: number;
  generated: number;
  owed: number;
}

/** Lo que generó cada terapeuta en el mes y lo que hay que pagarle */
export async function payrollFor(centerId: string, month: string): Promise<TherapistPay[]> {
  const [members, patients] = await Promise.all([
    prisma.centerMember.findMany({
      where: { centerId, role: "terapeuta" },
      select: { userEmail: true, name: true, payMode: true, payValue: true, noShowValue: true },
    }),
    prisma.patient.findMany({
      where: { centerId },
      select: { id: true, sessionValue: true, therapistEmail: true },
    }),
  ]);

  const valorDe = new Map(patients.map((p) => [p.id, p.sessionValue || 0]));
  const terapeutaDe = new Map(patients.map((p) => [p.id, p.therapistEmail]));

  const sessions = await prisma.sessionRecord.findMany({
    where: { patientId: { in: patients.map((p) => p.id) }, date: { startsWith: month } },
    select: { patientId: true, value: true, createdBy: true, attended: true, date: true },
  });

  // Si la registró la Administradora (o alguien ajeno al equipo), cuenta para la terapeuta a cargo del paciente
  const terapeutas = new Set(members.map((m) => m.userEmail));
  const dueñaDe = (s: { patientId: number; createdBy: string }) =>
    s.createdBy && terapeutas.has(s.createdBy) ? s.createdBy : terapeutaDe.get(s.patientId);

  return members.map((m) => {
    const todas = sessions.filter((s) => dueñaDe(s) === m.userEmail);
    const suyas = todas.filter((s) => s.attended);
    const inasistencias = todas.filter((s) => !s.attended);
    const generated = suyas.reduce(
      (acc, s) => acc + (s.value !== null && s.value !== undefined ? s.value : valorDe.get(s.patientId) ?? 0),
      0
    );
    const days = new Set(suyas.map((s) => s.date)).size;
    const mode = (m.payMode as PayMode) ?? "porcentaje";
    const base =
      mode === "porcentaje" ? Math.round((generated * m.payValue) / 100)
      : mode === "fijo_sesion" ? suyas.length * m.payValue
      : mode === "jornada" ? days * m.payValue
      : m.payValue;
    // La inasistencia se paga aparte en los modos por sesión o por jornada; el sueldo fijo ya la cubre
    const owed = base + (mode === "sueldo" ? 0 : inasistencias.length * (m.noShowValue || 0));

    return {
      email: m.userEmail,
      name: m.name || m.userEmail,
      payMode: mode,
      payValue: m.payValue,
      noShowValue: m.noShowValue || 0,
      sessions: suyas.length,
      noShows: inasistencias.length,
      days,
      generated,
      owed,
    };
  }).sort((a, b) => b.generated - a.generated);
}
