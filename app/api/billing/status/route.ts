import { NextResponse } from "next/server";
import { unauthorized } from "@/lib/apiAuth";
import { getBillingStatus, getSetting } from "@/lib/billing";
import { getScope, billingEmail } from "@/lib/center";
import { prisma } from "@/lib/db";
import { stripeEnabled } from "@/lib/stripe";

export async function GET() {
  const scope = await getScope();
  if (!scope) return unauthorized();
  try {
    // Una terapeuta de Centro usa el plan y los créditos del Centro, no los de su cuenta personal
    const status = await getBillingStatus(billingEmail(scope));
    const [tiers, packs, features] = await Promise.all([
      prisma.planTier.findMany({ where: { active: true, isAddon: false }, orderBy: { sortOrder: "asc" } }),
      prisma.creditPack.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
      prisma.aiFeature.findMany({ where: { active: true }, orderBy: { creditCost: "asc" } }),
    ]);
    const warningPct = Number(await getSetting("credits_warning_pct", "80"));
    return NextResponse.json({
      plan: status.planName,
      tierCode: status.subscription.tierCode,
      status: status.effectiveStatus,
      billingCycle: status.subscription.billingCycle,
      trialEndsAt: status.subscription.trialEndsAt,
      currentPeriodEnd: status.subscription.currentPeriodEnd,
      credits: {
        includedTotal: status.includedTotal,
        includedRemaining: status.includedRemaining,
        purchased: status.purchased,
        totalRemaining: status.totalRemaining,
        warningPct,
      },
      maxPatients: status.maxPatients,
      center: scope.centerId ? { name: scope.centerName, isAdmin: scope.isAdmin, adminEmail: scope.adminEmail } : null,
      stripeEnabled: stripeEnabled(),
      hasStripeSubscription: !!status.subscription.stripeSubscriptionId,
      tiers,
      packs,
      features,
    });
  } catch (err) {
    console.error("Billing status error:", err);
    return NextResponse.json({ error: "Error de facturación" }, { status: 500 });
  }
}
