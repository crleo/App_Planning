"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import type { ImportSingleResult } from "@/actions/import-actions";

interface ImportDropzoneProps {
  onClose: () => void;
}

export function ImportDropzone({ onClose }: ImportDropzoneProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [results, setResults] = useState<ImportSingleResult[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploading(true);
    setResults([]);
    setUploadError(null);

    const formData = new FormData();
    Array.from(fileList).forEach((f) => formData.append("files", f));

    try {
      const res = await fetch("/api/import/files", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        results?: ImportSingleResult[];
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        setUploadError(
          data?.error ?? `Échec de l'import (HTTP ${res.status}). Vérifiez la taille et le format des fichiers.`
        );
        return;
      }

      setResults(Array.isArray(data.results) ? data.results : []);
      router.refresh();
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? `Erreur réseau pendant l'import : ${err.message}`
          : "Erreur réseau inattendue pendant l'import."
      );
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-md dark:border-slate-800 dark:bg-slate-900/90">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Import manuel (.FIT, .GPX, .TCX)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Déduplication automatique SHA-256 et calcul NP / TSS / rTSS / hrTSS.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
          isDragging
            ? "border-sky-500 bg-sky-500/10"
            : "border-slate-300 bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:border-slate-500"
        }`}
      >
        <UploadCloud className="mb-2 h-8 w-8 text-sky-500 dark:text-sky-400" />
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
          {isUploading
            ? "Analyse physiologique en cours..."
            : "Glissez-déposez vos fichiers .fit, .gpx ou .tcx ici"}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          ou touchez pour sélectionner un fichier
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".fit,.gpx,.tcx"
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>

      {uploadError && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{uploadError}</span>
        </div>
      )}

      {results.length > 0 && (
        <div className="mt-4 space-y-2">
          {results.map((r, idx) => (
            <div
              key={`${r.filename}-${idx}`}
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                r.status === "imported"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                  : r.status === "duplicate"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
              }`}
            >
              {r.status === "imported" && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              {r.status === "duplicate" && (
                <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              {r.status === "error" && (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              )}
              <span className="font-semibold">{r.filename} :</span>
              <span>{r.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}