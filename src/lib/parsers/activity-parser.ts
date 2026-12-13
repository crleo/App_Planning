import crypto from "node:crypto";
import { parseFitBuffer, type ParsedActivity } from "./fit-parser";
import { parseGpxOrTcx } from "./xml-track-parser";

/**
 * Vérifie la signature binaire officielle FIT aux octets 8..11 (".FIT" = 0x2E, 0x46, 0x49, 0x54)
 */
export function hasFitBinarySignature(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  return (
    buffer[8] === 0x2e && // '.'
    buffer[9] === 0x46 && // 'F'
    buffer[10] === 0x49 && // 'I'
    buffer[11] === 0x54 // 'T'
  );
}

export function computeBufferSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function parseActivityBuffer(
  buffer: Buffer,
  filenameHint?: string | null
): {
  parsed: ParsedActivity;
  fileHash: string;
  detectedFormat: "fit" | "gpx" | "tcx";
} {
  if (!buffer || buffer.length === 0) {
    throw new Error("Fichier vide reçu.");
  }

  const fileHash = computeBufferSha256(buffer);
  const lowerName = (filenameHint ?? "").toLowerCase();

  // 1. Priorité absolue à la signature binaire .FIT (octets 8..11), même si iOS omet l'extension
  if (hasFitBinarySignature(buffer) || lowerName.endsWith(".fit")) {
    const parsed = parseFitBuffer(buffer);
    return { parsed, fileHash, detectedFormat: "fit" };
  }

  // 2. Sinon analyse XML (.gpx ou .tcx) — retrait éventuel d'un BOM UTF-8
  const textContent = buffer.toString("utf-8").replace(/^\uFEFF/, "").trim();
  if (textContent.startsWith("<") || lowerName.endsWith(".gpx") || lowerName.endsWith(".tcx")) {
    const parsed = parseGpxOrTcx(textContent);
    const detectedFormat = /<(?:[a-z0-9_-]+:)?TrainingCenterDatabase\b/i.test(textContent)
      ? "tcx"
      : "gpx";
    return { parsed, fileHash, detectedFormat };
  }

  throw new Error(
    "Format de fichier non supporté. Signature binaire .FIT absente et contenu XML invalide."
  );
}