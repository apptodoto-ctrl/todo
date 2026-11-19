import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { isCountry, countryConfig } from "@/lib/countries";
import { notifyTeam } from "@/lib/notifyTeam";

export async function POST(req: Request) {
  try {
    const { name, email, password, currency, country } = await req.json();

    if (!name?.trim() || !email?.trim() || !password) {
      return NextResponse.json({ error: "Todos los campos son requeridos" }, { status: 400 });
    }

    if (password.length < 6) {
      return NextResponse.json({ error: "La contraseña debe tener al menos 6 caracteres" }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "Ya existe una cuenta con este correo" }, { status: 409 });
    }

    const hashed = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password: hashed,
        // El país define la moneda y el documento que se pide a cada paciente
        ...(isCountry(country)
          ? { country, currency: countryConfig(country).currency }
          : currency && ["CLP", "ARS", "COP", "USD"].includes(currency)
            ? { currency }
            : {}),
      },
    });

    // Aviso al equipo TOdo de cada cuenta nueva (prueba gratis incluida)
    void notifyTeam("Nueva cuenta", [
      `Nombre: <strong>${user.name}</strong>`,
      `Correo: ${user.email}`,
      `País: ${user.country || "sin indicar"} · moneda ${user.currency}`,
      `Creada: ${new Date().toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" })}`,
    ]);

    return NextResponse.json({ id: user.id, name: user.name, email: user.email }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Error al crear la cuenta" }, { status: 500 });
  }
}
