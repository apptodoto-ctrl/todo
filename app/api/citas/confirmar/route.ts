import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** La familia confirma la asistencia desde el correo. Sin sesión: el enlace lleva su propia clave. */
async function porEnlace(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id"));
  const t = String(req.nextUrl.searchParams.get("t") ?? "");
  if (!Number.isInteger(id) || t.length < 16) return null;
  const apt = await prisma.appointment.findUnique({ where: { id } });
  if (!apt || !apt.confirmToken || apt.confirmToken !== t) return null;
  return apt;
}

export async function GET(req: NextRequest) {
  const apt = await porEnlace(req);
  if (!apt) return NextResponse.json({ error: "Este enlace no es válido" }, { status: 404 });
  const therapist = await prisma.user.findUnique({ where: { email: apt.createdBy }, select: { name: true } });
  const patient = apt.patientId ? await prisma.patient.findUnique({ where: { id: apt.patientId }, select: { name: true } }) : null;
  return NextResponse.json({
    date: apt.date, time: apt.time, duration: apt.duration, type: apt.type, location: apt.location,
    status: apt.status, therapist: therapist?.name ?? "", patient: patient?.name ?? apt.title,
  });
}

export async function POST(req: NextRequest) {
  const apt = await porEnlace(req);
  if (!apt) return NextResponse.json({ error: "Este enlace no es válido" }, { status: 404 });
  if (apt.status === "cancelada") return NextResponse.json({ error: "Esta sesión fue cancelada. Habla con tu terapeuta.", status: apt.status }, { status: 409 });
  if (apt.status !== "agendada") return NextResponse.json({ ok: true, status: apt.status, already: true });
  await prisma.appointment.update({ where: { id: apt.id }, data: { status: "confirmada" } });
  return NextResponse.json({ ok: true, status: "confirmada" });
}
