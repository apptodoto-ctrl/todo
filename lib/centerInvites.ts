import { sendEmail } from "@/lib/email";

/** Correo de invitación al equipo; se usa al invitar y al reenviar/corregir una invitación */
export async function sendInviteEmail(params: { email: string; name: string; centerName: string; token: string }) {
  const base = process.env.NEXTAUTH_URL || "https://app.todo-to.com";
  const link = `${base}/auth/invitacion?token=${params.token}`;
  await sendEmail(
    params.email,
    `${params.centerName} te invitó a TOdo Therapy`,
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;">
      <div style="background:linear-gradient(135deg,#8b5cf6,#7c3aed);padding:24px;border-radius:12px 12px 0 0;">
        <h1 style="color:#fff;margin:0;font-size:20px;">Te sumaron al equipo</h1>
      </div>
      <div style="background:#f8fafc;padding:24px;border-radius:0 0 12px 12px;border:1px solid #e2e8f0;border-top:none;">
        <p style="color:#1e293b;margin:0 0 10px;">Hola ${params.name},</p>
        <p style="color:#475569;margin:0 0 18px;line-height:1.5;">
          <strong>${params.centerName}</strong> te invitó a trabajar en TOdo Therapy. Crea tu contraseña y entra con tu propio acceso.
        </p>
        <a href="${link}" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold;">Crear mi acceso</a>
        <p style="color:#94a3b8;font-size:12px;margin:18px 0 0;">Si no esperabas esta invitación, puedes ignorar este correo.</p>
      </div>
    </div>`
  );
}
