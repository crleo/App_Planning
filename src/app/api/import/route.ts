import { NextRequest, NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/auth";
import { ingestWorkoutBuffer } from "@/actions/import-actions";

export const runtime = "nodejs";

const MAX_IMPORT_BYTES = 25 * 1024 * 1024; // 25 Mo max

export async function POST(req: NextRequest) {
  // 1. Authentification temps constant (clé API personnelle utilisateur ou VELOX_API_KEY propriétaire)
  const apiAuth = await authenticateApiKey(req);

  if (!apiAuth) {
    return NextResponse.json(
      { ok: false, error: "Non autorisé : en-tête x-api-key manquant ou invalide." },
      { status: 401 }
    );
  }

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let fileBuffer: Buffer | null = null;
    let filename = req.headers.get("x-filename") ?? "coros_activity.fit";

    // 2. Cas multipart/form-data (champ 'file' ou premier fichier envoyé par iOS Shortcuts)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const explicitFile = formData.get("file");

      if (explicitFile instanceof File && explicitFile.size > 0) {
        filename = explicitFile.name || filename;
        fileBuffer = Buffer.from(await explicitFile.arrayBuffer());
      } else {
        for (const [, value] of formData.entries()) {
          if (value instanceof File && value.size > 0) {
            filename = value.name || filename;
            fileBuffer = Buffer.from(await value.arrayBuffer());
            break;
          }
        }
      }
    } else {
      // 3. Cas corps binaire brut (application/octet-stream ou envoi direct iOS)
      const rawArrayBuffer = await req.arrayBuffer();
      if (rawArrayBuffer.byteLength > 0) {
        fileBuffer = Buffer.from(rawArrayBuffer);
      }
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Aucun fichier valide trouvé dans la requête." },
        { status: 400 }
      );
    }

    if (fileBuffer.length > MAX_IMPORT_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Fichier trop volumineux (max 25 Mo)." },
        { status: 413 }
      );
    }

    const result = await ingestWorkoutBuffer({
      buffer: fileBuffer,
      filename,
      source: "coros_ios",
      userId: apiAuth.userId,
    });

    if (result.status === "error") {
      return NextResponse.json(
        { ok: false, status: result.status, error: result.message },
        { status: 422 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        status: result.status,
        workoutId: result.workoutId,
        message: result.message,
      },
      { status: result.status === "duplicate" ? 200 : 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur serveur interne";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}