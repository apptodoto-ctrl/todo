import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { cleanTags } from "@/lib/documents";
import { unauthorized, forbidden, notFound } from "@/lib/apiAuth";
import { getScope, parsePermissions, seatUsage } from "@/lib/center";
import { parseSchedule } from "@/lib/schedule";
import { sendInviteEmail } from "@/lib/centerInvites";
import { randomBytes } from "crypto";

type Params = Promise<{ id: string }>;

async function loadMember(id: string, centerId: string) {
  const member = await prisma.centerMember.findUnique({ where: { id } });
  if (!member || member.centerId !== centerId) return null;
  return member;
}

/** Cambiar permisos, desactivar o reactivar a una terapeuta */
export async function PATCH(req: Request, { params }: { params: Params }) {
  const scope = await getScope();
  if (!scope) return unauthorized();
  if (!scope.centerId || !scope.isAdmin) return forbidden();
  try {
    const { id } = await params;
    const member = await loadMember(id, scope.centerId);
    if (!member) return notFound();
    if (member.role === "administradora") {
      return NextResponse.json({ error: "La Administradora no se puede editar desde aquí" }, { status: 400 });
    }

    const body = await req.json();

    // Mientras no acepte, se puede corregir el correo de la invitación (y se vuelve a enviar)
    let nuevoCorreo: string | null = null;
    if (body.email !== undefined && String(body.email).trim().toLowerCase() !== member.userEmail) {
      if (member.joinedAt !== null) {
        return NextResponse.json({ error: "Esta terapeuta ya entró con ese correo; no se puede cambiar." }, { status: 400 });
      }
      nuevoCorreo = String(body.email).trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nuevoCorreo)) return NextResponse.json({ error: "Escribe un correo válido" }, { status: 400 });
      const ocupado = await prisma.centerMember.findFirst({ where: { userEmail: nuevoCorreo, active: true } });
      if (ocupado) return NextResponse.json({ error: ocupado.centerId === scope.centerId ? "Ese correo ya está en tu equipo" : "Ese correo ya pertenece a otro Centro" }, { status: 409 });
    }
    const reenviar = body.resend === true || nuevoCorreo !== null;
    const token = reenviar && member.joinedAt === null ? (member.inviteToken || randomBytes(24).toString("hex")) : member.inviteToken;

    // Reactivar necesita un cupo libre
    if (body.active === true && !member.active) {
      const seats = await seatUsage(scope.centerId);
      if (seats.free <= 0) {
        return NextResponse.json({ error: "No te quedan cupos libres para reactivarla", needsExtraSeat: true, seats }, { status: 409 });
      }
    }

    // Antes de desactivar hay que decidir qué pasa con sus pacientes
    if (body.active === false && member.active) {
      const pacientes = await prisma.patient.count({ where: { centerId: scope.centerId, therapistEmail: member.userEmail } });
      if (pacientes > 0 && !body.transferTo && body.leaveUnassigned !== true) {
        return NextResponse.json(
          { error: `${member.name || member.userEmail} tiene ${pacientes} paciente${pacientes === 1 ? "" : "s"} a cargo. Elige a quién se los traspasas.`, needsTransfer: true, patients: pacientes },
          { status: 409 }
        );
      }
      if (body.transferTo) {
        const destino = await prisma.centerMember.findFirst({
          where: { centerId: scope.centerId, userEmail: String(body.transferTo), active: true },
        });
        if (!destino) return NextResponse.json({ error: "Esa terapeuta no está activa en el Centro" }, { status: 400 });
        await prisma.patient.updateMany({
          where: { centerId: scope.centerId, therapistEmail: member.userEmail },
          data: { therapistEmail: destino.userEmail, therapist: destino.name || destino.userEmail },
        });
      }
    }

    const updated = await prisma.centerMember.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).slice(0, 120) } : {}),
        ...(nuevoCorreo ? { userEmail: nuevoCorreo } : {}),
        ...(token !== member.inviteToken ? { inviteToken: token } : {}),
        ...(body.active !== undefined ? { active: body.active === true } : {}),
        ...(body.permissions !== undefined ? { permissions: parsePermissions(body.permissions) as never } : {}),
        ...(body.schedule !== undefined ? { schedule: parseSchedule(body.schedule) as never } : {}),
        ...(["porcentaje", "fijo_sesion", "sueldo", "jornada"].includes(body.payMode) ? { payMode: body.payMode } : {}),
        ...(body.payValue !== undefined ? { payValue: Math.max(0, Number(body.payValue) || 0) } : {}),
        ...(body.noShowValue !== undefined ? { noShowValue: Math.max(0, Number(body.noShowValue) || 0) } : {}),
        ...(body.agendaDigest !== undefined ? { agendaDigest: body.agendaDigest === true } : {}),
        // Licencia: pausa sin perder el cupo
        ...(body.pausedUntil !== undefined
          ? { pausedUntil: body.pausedUntil ? new Date(String(body.pausedUntil)) : null, pausedReason: String(body.pausedReason ?? "").slice(0, 120) }
          : {}),
        // Perfil profesional que sale en los informes
        ...(body.title !== undefined ? { title: String(body.title).slice(0, 120) } : {}),
        ...(body.registryId !== undefined ? { registryId: String(body.registryId).slice(0, 60) } : {}),
        ...(body.specialty !== undefined ? { specialty: String(body.specialty).slice(0, 120) } : {}),
        ...(body.specialties !== undefined ? { specialties: cleanTags(body.specialties) } : {}),
      },
    });

    if (reenviar && updated.joinedAt === null && updated.inviteToken) {
      sendInviteEmail({ email: updated.userEmail, name: updated.name, centerName: scope.centerName, token: updated.inviteToken })
        .catch((err) => console.error("[center] reenvío de invitación falló:", err));
    }

    return NextResponse.json({ ...updated, permissions: parsePermissions(updated.permissions) });
  } catch (err) {
    console.error("Center member update error:", err);
    return NextResponse.json({ error: "No se pudo actualizar" }, { status: 500 });
  }
}

/** Quitar una invitación que todavía no se aceptó */
export async function DELETE(_: Request, { params }: { params: Params }) {
  const scope = await getScope();
  if (!scope) return unauthorized();
  if (!scope.centerId || !scope.isAdmin) return forbidden();
  try {
    const { id } = await params;
    const member = await loadMember(id, scope.centerId);
    if (!member) return notFound();
    if (member.joinedAt !== null) {
      return NextResponse.json({ error: "Esta terapeuta ya entró. Desactívala en vez de borrarla." }, { status: 400 });
    }
    await prisma.centerMember.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}
