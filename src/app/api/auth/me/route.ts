import { NextResponse } from "next/server";
import { getCurrentUser, getUsersCount } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [user, usersCount] = await Promise.all([getCurrentUser(), getUsersCount()]);
    const registrationOpen =
      usersCount === 0 ||
      (process.env.ALLOW_REGISTRATION ?? "true").toLowerCase() !== "false";

    return NextResponse.json({
      ok: true,
      user,
      isFirstSetup: usersCount === 0,
      registrationOpen,
    });
  } catch (err) {
    console.error("[PlanSport][GET /api/auth/me]", err);
    return NextResponse.json({ ok: false, error: "Erreur session." }, { status: 500 });
  }
}
