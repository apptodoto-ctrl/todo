import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { unauthorized, forbidden, notFound } from "@/lib/apiAuth";
import { getScope, loadPatient, ownerFields } from "@/lib/center";
import { sendEmail } from "@/lib/email";

type Params = Promise<{ id: string }>;

/**
 * Notas internas del equipo sobre un paciente. Las ven la Administradora
 * y la terapeuta a cargo; nunca aparecen en un informe ni las ve la familia.
 */
export async function GET(_: Request, { params }: { params: Params }) {
  const scope = await getScope();
  if (!scope) return unauthorized();
  const { id } = await params;
  const { patient, status } = await loadPatient(scope, Number(id));
  if (status === 404) return notFound();
  if (status === 403 || !patient) return forbidden();

  const notes = await prisma.internalNote.findMany({
    where: { patientId: patient.id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(notes);
}

export async function POST(req: Request, { params }: { params: Params }) {
  const scope = await getScope();
  if (!scope) return unauthorized();
  try {
    const { id } = await params;
    const { patient, status } = await loadPatient(scope, Number(id));
    if (status === 404) return notFound();
    if (status === 403 || !patient) return forbidden();

    const { body, notifyEmail } = await req.json();
    const texto = String(body ?? "").trim();
    if (!texto) return NextResponse.json({ error: "Escribe la nota" }, { status: 400 });

    const note = await prisma.internalNote.create({
      data: {
        patientId: patient.id,
        body: texto.slice(0, 4000),
        authorName: scope.name,
        ...ownerFields(scope),
      },
    });

    // Avisar a una colega del Centro: le queda como tarea y le llega un correo
    const destino = scope.centerId && notifyEmail ? String(notifyEmail).trim().toLowerCase() : "";
    if (destino && destino !== scope.email) {
      const colega = await prisma.centerMember.findFirst({ where: { centerId: scope.centerId!, userEmail: destino, active: true } });
      if (colega) {
        await prisma.task.create({
          data: {
            title: `Nota de ${scope.name} sobre ${patient.name}`,
            description: texto.slice(0, 2000),
            category: "Clínico",
            priority: "media",
            patientId: patient.id,
            patientName: patient.name,
            assignedTo: destino,
            createdBy: scope.email,
            centerId: scope.centerId,
          },
        });
        const base = process.env.NEXTAUTH_URL || "https://app.todo-to.com";
        sendEmail(
          destino,
          `${scope.name} te dejó una nota sobre ${patient.name}`,
          `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;">
            <div style="background:linear-gradient(135deg,#8b5cf6,#7c3aed);padding:20px;border-radius:12px 12px 0 0;"><h1 style="color:white;margin:0;font-size:18px;">Nota del equipo</h1></div>
            <div style="background:#f8fafc;padding:20px;border-radius:0 0 12px 12px;border:1px solid #e2e8f0;">
              <p style="color:#1e293b;margin:0 0 8px;">Hola ${(colega.name || "").split(" ")[0] || ""}, <strong>${scope.name}</strong> te dejó una nota sobre <strong>${patient.name}</strong>:</p>
              <blockquote style="margin:0 0 14px;padding:10px 14px;background:white;border-left:3px solid #7c3aed;color:#475569;">${texto.replace(/</g, "&lt;")}</blockquote>
              <a href="${base}/dashboard/usuarios?paciente=${patient.id}" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:bold;font-size:14px;">Ver la ficha</a>
              <p style="color:#94a3b8;font-size:12px;margin:14px 0 0;">También te quedó como tarea pendiente en TOdo.</p>
            </div>
          </div>`
        ).catch((err) => console.error("[notes] aviso a colega falló:", err));
      }
    }
    return NextResponse.json(note, { status: 201 });
  } catch {
    return NextResponse.json({ error: "No se pudo guardar la nota" }, { status: 500 });
  }
}
