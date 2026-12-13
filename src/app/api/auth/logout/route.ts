import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[PlanSport][POST /api/auth/logout]", err);
    return NextResponse.json({ ok: false, error: "Erreur déconnexion." }, { status: 500 });
  }
}
