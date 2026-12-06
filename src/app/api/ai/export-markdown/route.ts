import { NextRequest, NextResponse } from "next/server";
import {
  generateWeeklyMarkdownReport,
  type ExportScope,
  type MarkdownExportOptions,
  type PromptPresetId,
} from "@/lib/ai-markdown-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const scope = (sp.get("scope") as ExportScope | null) ?? "last_7d";
    const preset = (sp.get("preset") as PromptPresetId | null) ?? "weekly_review";
    const referenceMonday = sp.get("week") ?? undefined;
    const download = sp.get("download") === "1";

    const result = await generateWeeklyMarkdownReport({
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
  try {
    const body = (await req.json().catch(() => ({}))) as MarkdownExportOptions & {
      download?: boolean;
    };
    const result = await generateWeeklyMarkdownReport(body);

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
