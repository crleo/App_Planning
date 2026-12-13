import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import {
  exchangeStravaCode,
  upsertStravaConnection,
} from "@/lib/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const errorParam = req.nextUrl.searchParams.get("error");
  if (errorParam) {
    return NextResponse.redirect(
      new URL(`/?tab=calendar&strava=denied`, req.url)
    );
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const scope = req.nextUrl.searchParams.get("scope") ?? "read,activity:read_all";
  const expectedCookie = req.cookies.get("strava_oauth_state")?.value ?? "";
  const [cookieUserId, cookieState] = expectedCookie.split(":");

  if (
    !code ||
    !state ||
    !cookieState ||
    state !== cookieState ||
    Number(cookieUserId) !== auth.user.id
  ) {
    return NextResponse.redirect(
      new URL("/?tab=calendar&strava=invalid_state", req.url)
    );
  }

  try {
    const token = await exchangeStravaCode(code);
    await upsertStravaConnection(auth.user.id, token, scope);

    const res = NextResponse.redirect(
      new URL("/?tab=calendar&strava=connected", req.url)
    );
    res.cookies.delete("strava_oauth_state");
    return res;
  } catch (err) {
    console.error("[PlanSport][Strava callback]", err);
    const res = NextResponse.redirect(
      new URL("/?tab=calendar&strava=error", req.url)
    );
    res.cookies.delete("strava_oauth_state");
    return res;
  }
}
