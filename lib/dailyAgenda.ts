import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

const TZ: Record<string, string> = { CL: "America/Santiago", CO: "America/Bogota", AR: "America/Argentina/Buenos_Aires" };

function localParts(tz: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
}

const TIPO: Record<string, string> = { sesion: "Sesión", evaluacion: "Evaluación", reunion: "Reunión", grupal: "Grupal" };

/**
 * Cada mañana (desde las 7, hora del Centro) cada terapeuta recibe su agenda
 * del día, con la secuencia del niño cuando pasa por más de un servicio.
 * Corre dentro del cron de recordatorios; manda una vez por día.
 */
export async function sendDailyAgendas(): Promise<number> {
  const centers = await prisma.center.findMany({
    select: { id: true, name: true, country: true, members: { where: { active: true, joinedAt: { not: null }, agendaDigest: true }, select: { id: true, userEmail: true, name: true, lastAgendaSentOn: true } } },
  });
  let sent = 0;
  for (const c of centers) {
    const { date, hour } = localParts(TZ[c.country] ?? "America/Santiago");
    if (hour < 7) continue;
    const pendientes = c.members.filter((m) => m.lastAgendaSentOn !== date);
    if (pendientes.length === 0) continue;

    const delDia = await prisma.appointment.findMany({
      where: { centerId: c.id, date, status: { not: "cancelada" } },
      orderBy: { time: "asc" },
    });
    const nombres = new Map(c.members.map((m) => [m.userEmail, m.name || m.userEmail]));
    const base = process.env.NEXTAUTH_URL || "https://app.todo-to.com";

    for (const m of pendientes) {
      const mias = delDia.filter((a) => a.createdBy === m.userEmail);
      // Sin citas no se manda nada, pero se marca para no volver a revisar hoy
      if (mias.length === 0) {
        await prisma.centerMember.update({ where: { id: m.id }, data: { lastAgendaSentOn: date } });
        continue;
      }
      const filas = mias.map((a) => {
        const otras = a.patientId ? delDia.filter((o) => o.patientId === a.patientId && o.id !== a.id && o.createdBy !== m.userEmail) : [];
        const secuencia = otras.length
          ? `<div style="color:#64748b;font-size:12px;margin-top:3px;">También hoy: ${otras.map((o) => `${o.time} con ${nombres.get(o.createdBy) ?? o.createdBy}`).join(" · ")}</div>`
          : "";
        return `<div style="padding:10px 0;border-bottom:1px solid #e2e8f0;">
            <div><span style="display:inline-block;min-width:52px;font-weight:bold;color:#7c3aed;">${a.time}</span> <strong style="color:#1e293b;">${a.title}</strong> <span style="color:#94a3b8;font-size:12px;">· ${TIPO[a.type] ?? a.type} · ${a.duration} min${a.status === "confirmada" ? " · ✅ confirmada" : ""}</span></div>
            ${secuencia}
          </div>`;
      }).join("");
      const fecha = new Date(`${date}T12:00:00`).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
      try {
        await sendEmail(
          m.userEmail,
          `Tu agenda de hoy · ${mias.length} ${mias.length === 1 ? "sesión" : "sesiones"}`,
          `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;">
            <div style="background:linear-gradient(135deg,#8b5cf6,#7c3aed);padding:22px;border-radius:12px 12px 0 0;">
              <h1 style="color:white;margin:0;font-size:19px;">📅 Tu agenda de hoy</h1>
              <p style="color:#ede9fe;margin:4px 0 0;font-size:13px;text-transform:capitalize;">${fecha} · ${c.name}</p>
            </div>
            <div style="background:#f8fafc;padding:18px 22px;border-radius:0 0 12px 12px;border:1px solid #e2e8f0;">
              <p style="color:#1e293b;margin:0 0 6px;">Hola ${(m.name || "").split(" ")[0] || "hola"}, hoy tienes:</p>
              ${filas}
              <p style="margin:16px 0 0;"><a href="${base}/dashboard/calendario" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:bold;font-size:14px;">Abrir mi agenda</a></p>
              <p style="color:#94a3b8;font-size:11px;margin:14px 0 0;">Tip: abre app.todo-to.com en tu celular y usa «Agregar a pantalla de inicio» para tenerla como app.</p>
            </div>
          </div>`
        );
        await prisma.centerMember.update({ where: { id: m.id }, data: { lastAgendaSentOn: date } });
        sent++;
      } catch (err) {
        console.error(`[agenda] no se pudo enviar a ${m.userEmail}:`, err);
      }
    }
  }
  return sent;
}
