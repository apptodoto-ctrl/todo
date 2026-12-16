import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { unauthorized } from "@/lib/apiAuth";
import { getScope, ownPatientsScope, billingEmail, canSeeMoney } from "@/lib/center";
import { packagesFor } from "@/lib/sessionPackages";

/**
 * Resumen económico de la consulta: facturado del mes, pendiente de cobro
 * y detalle por paciente. Alimenta la pestaña Facturación, el inicio y la
 * alerta de deuda del listado de usuarios.
 */
export async function GET(req: NextRequest) {
  const scope = await getScope();
  if (!scope) return unauthorized();
  if (!canSeeMoney(scope)) {
    return NextResponse.json({ error: "La información financiera la ve la Administradora. Pídele el permiso si la necesitas.", code: "sin_finanzas" }, { status: 403 });
  }
  try {
    const monthParam = req.nextUrl.searchParams.get("month"); // YYYY-MM
    const now = new Date();
    const month = monthParam || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const [user, patients] = await Promise.all([
      prisma.user.findUnique({ where: { email: billingEmail(scope) }, select: { currency: true } }),
      prisma.patient.findMany({
        where: ownPatientsScope(scope),
        select: { id: true, name: true, sessionValue: true, status: true, initials: true, color: true },
      }),
    ]);
    const patientIds = patients.map((p) => p.id);
    const sessions = await prisma.sessionRecord.findMany({
      where: { patientId: { in: patientIds } },
      select: { id: true, patientId: true, date: true, attended: true, paid: true, value: true },
    });

    const valueOf = new Map(patients.map((p) => [p.id, p.sessionValue || 0]));
    // Cada sesión puede tener su propio valor; si no, vale el del usuario
    const valueOfSession = (s: { patientId: number; value: number | null }) =>
      s.value !== null && s.value !== undefined ? s.value : valueOf.get(s.patientId) ?? 0;
    // Solo las sesiones a las que el paciente asistió generan cobro
    const billable = sessions.filter((s) => s.attended);

    const monthSessions = billable.filter((s) => s.date.startsWith(month));
    const sum = (list: typeof billable) => list.reduce((acc, s) => acc + valueOfSession(s), 0);

    const byPatient = patients
      .map((p) => {
        const mine = billable.filter((s) => s.patientId === p.id);
        const unpaid = mine.filter((s) => !s.paid);
        const mineMonth = mine.filter((s) => s.date.startsWith(month));
        const sinValor = mine.filter((s) => valueOfSession(s) === 0).length;
        return {
          id: p.id,
          name: p.name,
          sessionsWithoutValue: sinValor,
          initials: p.initials,
          color: p.color,
          status: p.status,
          sessionValue: p.sessionValue || 0,
          sessionsMonth: mineMonth.length,
          amountMonth: sum(mineMonth),
          unpaidCount: unpaid.length,
          unpaidAmount: sum(unpaid),
        };
      })
      .sort((a, b) => b.unpaidAmount - a.unpaidAmount || b.amountMonth - a.amountMonth);

    const packages = await packagesFor(scope);
    const openPackages = packages.filter((p) => p.status === "activo" || p.status === "vencido");

    return NextResponse.json({
      month,
      packages,
      packagesEndingSoon: packages.filter((p) => p.endingSoon).length,
      packagesExpired: packages.filter((p) => p.expired && p.remaining > 0).length,
      packagesUnpaid: openPackages.filter((p) => !p.paid).length,
      currency: user?.currency ?? "CLP",
      invoicedMonth: sum(monthSessions),
      sessionsMonth: monthSessions.length,
      paidMonth: sum(monthSessions.filter((s) => s.paid)),
      pendingMonth: sum(monthSessions.filter((s) => !s.paid)),
      pendingTotal: sum(billable.filter((s) => !s.paid)),
      pendingPatients: byPatient.filter((p) => p.unpaidCount > 0).length,
      byPatient,
    });
  } catch (err) {
    console.error("Finance summary error:", err);
    return NextResponse.json({ error: "No se pudo calcular el resumen" }, { status: 500 });
  }
}
