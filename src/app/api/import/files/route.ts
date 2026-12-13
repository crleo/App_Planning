import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireApiUser } from "@/lib/auth";
import { ingestWorkoutBuffer, type ImportSingleResult } from "@/actions/import-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 Mo par fichier
const MAX_BATCH_BYTES = 50 * 1024 * 1024; // 50 Mo au total par lot

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { ok: false, error: "Requête multipart/form-data attendue." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const rawFiles = formData.getAll("files");
    const files = rawFiles.filter((f): f is File => f instanceof File && f.size > 0);

    if (files.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Aucun fichier valide reçu." },
        { status: 400 }
      );
    }

    let totalBytes = 0;
    for (const f of files) {
      if (f.size > MAX_SINGLE_FILE_BYTES) {
        return NextResponse.json(
          {
            ok: false,
            error: `Le fichier « ${f.name} » dépasse la limite autorisée de 25 Mo.`,
          },
          { status: 413 }
        );
      }
      totalBytes += f.size;
      if (totalBytes > MAX_BATCH_BYTES) {
        return NextResponse.json(
          {
            ok: false,
            error: "La taille totale du lot dépasse la limite autorisée de 50 Mo.",
          },
          { status: 413 }
        );
      }
    }

    const results: ImportSingleResult[] = [];
    let importedCount = 0;

    for (const file of files) {
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const res = await ingestWorkoutBuffer({
        buffer,
        filename: file.name,
        source: "manual_upload",
        userId: auth.user.id,
        skipRevalidate: true,
      });
      if (res.status === "imported") {
        importedCount++;
      }
      results.push(res);
    }

    if (importedCount > 0) {
      revalidatePath("/");
    }

    return NextResponse.json({ ok: true, results });
  } catch (err) {
    console.error("[PlanSport][POST /api/import/files]", err);
    return NextResponse.json(
      { ok: false, error: "Erreur serveur lors de l'import des fichiers." },
      { status: 500 }
    );
  }
}
