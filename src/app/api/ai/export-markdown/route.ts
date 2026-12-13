import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import {
  generateWeeklyMarkdownReport,
  type ExportScope,
  type MarkdownExportOptions,
  type PromptPresetId,
} from "@/lib/ai-markdown-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    const sp = req.nextUrl.searchParams;
    const scope = (sp.get("scope") as ExportScope | null) ?? "last_7d";
    const preset = (sp.get("preset") as PromptPresetId | null) ?? "weekly_review";
    const referenceMonday = sp.get("week") ?? undefined;
    const download = sp.get("download") === "1";

    const result = await generateWeeklyMarkdownReport({
      userId: auth.user.id,
      scope,
      preset,
      referenceMonday,
    });

    if (download) {
      return new NextResponse(result.markdown, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="${result.filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur génération du résumé Markdown.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    const body = (await req.json().catch(() => ({}))) as MarkdownExportOptions & {
      download?: boolean;
    };
    const result = await generateWeeklyMarkdownReport({
      ...body,
      userId: auth.user.id,
    });

    if (body.download) {
      return new NextResponse(result.markdown, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="${result.filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur génération du résumé Markdown.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
