import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import {
  buildStravaAuthorizeUrl,
  isStravaConfigured,
} from "@/lib/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  if (!isStravaConfigured()) {
    return NextResponse.redirect(
      new URL("/?tab=calendar&strava=unconfigured", req.url)
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  const authorizeUrl = buildStravaAuthorizeUrl(state, req.nextUrl.origin);

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set("strava_oauth_state", `${auth.user.id}:${state}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: 600,
  });
  return response;
}
