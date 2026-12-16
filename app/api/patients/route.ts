import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { unauthorized } from "@/lib/apiAuth";
import { getBillingStatus, hasFullAccess } from "@/lib/billing";
import { getScope, patientScope, ownerFields, billingEmail, can, canManageMoney, canSeeMoney, canSeeContact } from "@/lib/center";
import { extraTherapistsFor } from "@/lib/patientTeam";

export async function GET() {
  const scope = await getScope();
  if (!scope) return unauthorized();
  try {
    const patients = await prisma.patient.findMany({
      where: patientScope(scope),
      orderBy: { createdAt: "asc" },
    });
    const dinero = canSeeMoney(scope);
    const contacto = canSeeContact(scope);
    const visibles = dinero && contacto ? patients : patients.map((p) => ({
      ...p,
      ...(dinero ? {} : { sessionValue: 0 }),
      ...(contacto ? {} : { guardianPhone: "", guardianEmail: "", phone: "", email: "" }),
    }));
    return NextResponse.json(visibles);
  } catch {
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const scope = await getScope();
  if (!scope) return unauthorized();

  // En un Centro, crear pacientes es un permiso que decide la Administradora
  if (scope.centerId && !can(scope, "crearPacientes")) {
    return NextResponse.json(
      { error: "Tu Centro no te permite crear pacientes nuevos. Pídeselo a la Administradora." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    // La terapeuta a cargo es quien lo crea, salvo que se indique otra
    if (!canManageMoney(scope)) delete body.sessionValue;
    const therapistEmail = String(body.therapistEmail || scope.email);
    const extras = await extraTherapistsFor(scope, body.extraTherapists, therapistEmail);
    if ("error" in extras) return NextResponse.json({ error: extras.error }, { status: 400 });
    const base = {
      ...body,
      ...ownerFields(scope),
      therapistEmail,
      extraTherapists: extras.list,
    };

    // El equipo de TOdo no pasa por facturación
    if (scope.platformAdmin) {
      const patient = await prisma.patient.create({ data: base });
      return NextResponse.json(patient, { status: 201 });
    }

    const billing = await getBillingStatus(billingEmail(scope));
    if (!hasFullAccess(billing.effectiveStatus)) {
      return NextResponse.json(
        {
          error: scope.centerId && !scope.isAdmin
            ? "La suscripción del Centro está pendiente. Avísale a la Administradora."
            : "Tu período de prueba terminó. Elige un plan para crear nuevos usuarios (los existentes siguen visibles).",
          code: "subscription_expired",
        },
        { status: 402 }
      );
    }

    // El tope de pacientes se cuenta sobre todo el Centro, no por terapeuta
    if (billing.maxPatients !== null) {
      const count = await prisma.patient.count({
        where: scope.centerId ? { centerId: scope.centerId } : { createdBy: scope.email },
      });
      if (count >= billing.maxPatients) {
        const nextTier = await prisma.planTier.findFirst({
          where: {
            active: true,
            isAddon: false,
            OR: [{ maxPatients: null }, { maxPatients: { gt: billing.maxPatients } }],
          },
          orderBy: { sortOrder: "asc" },
        });
        return NextResponse.json(
          {
            error: `Alcanzaste el tope de ${billing.maxPatients} pacientes del plan.${nextTier ? ` El siguiente escalón (${nextTier.code}) permite ${nextTier.maxPatients ?? "pacientes sin tope"} por USD ${nextTier.priceMonthly}/mes.` : ""}`,
            code: "patient_limit",
            nextTier: nextTier?.code ?? null,
          },
          { status: 402 }
        );
      }
    }

    const patient = await prisma.patient.create({ data: base });
    return NextResponse.json(patient, { status: 201 });
  } catch (err) {
    console.error("Patient create error:", err);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}
