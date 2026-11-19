import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

/**
 * Aviso al correo de administración de TOdo (ajuste `billing_notify_email`
 * del panel): cuentas nuevas y movimientos de suscripción. Nunca interrumpe
 * la operación que lo dispara.
 */
export async function notifyTeam(subject: string, lines: string[]) {
  try {
    const setting = await prisma.pricingSetting.findUnique({ where: { key: "billing_notify_email" } });
    const to = setting?.value;
    if (!to?.includes("@")) return;
    await sendEmail(
      to,
      `TOdo · ${subject}`,
      `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;">
         <div style="background:linear-gradient(135deg,#8b5cf6,#7c3aed);padding:20px;border-radius:12px 12px 0 0;">
           <h1 style="color:white;margin:0;font-size:18px;">${subject}</h1>
         </div>
         <div style="background:#f8fafc;padding:20px;border-radius:0 0 12px 12px;border:1px solid #e2e8f0;">
           ${lines.map((l) => `<p style="color:#475569;margin:0 0 6px;">${l}</p>`).join("")}
         </div>
       </div>`
    );
  } catch (err) {
    console.error("notifyTeam error:", err);
  }
}
