"use client";

import { useRef, useState } from "react";
import {
  Camera,
  ImagePlus,
  Loader2,
  Sparkles,
  X,
  AlertCircle,
  Check,
  Flame,
} from "lucide-react";
import type { AnalyzedMealPhotoResult } from "@/app/api/nutrition/analyze-photo/route";

interface MealPhotoAnalyzerModalProps {
  onConfirmEntry: (entry: {
    label: string;
    proteinG: number;
    carbsMealG: number;
    carbsEffortG: number;
    fatG: number;
    directKcal?: number;
  }) => void;
  onClose: () => void;
}

/**
 * Redimensionne et compresse l'image côté client (max 1024px JPEG) pour un envoi rapide
 * même sur réseau mobile 4G, sans jamais stocker l'image en base SQLite.
 */
async function compressImageFile(file: File): Promise<{
  base64: string;
  mimeType: string;
  previewUrl: string;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Impossible de lire le fichier image."));
    reader.readAsDataURL(file);
  });

  // Si c'est un format que le canvas ne décode pas nativement (ex. HEIC sur desktop), envoyer tel quel
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Décodage canvas indisponible"));
      el.src = dataUrl;
    });

    const maxSide = 1024;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxSide || height > maxSide) {
      if (width >= height) {
        height = Math.round((height * maxSide) / width);
        width = maxSide;
      } else {
        width = Math.round((width * maxSide) / height);
        height = maxSide;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D indisponible");
    ctx.drawImage(img, 0, 0, width, height);

    const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const base64 = jpegDataUrl.split(",")[1] ?? "";
    return {
      base64,
      mimeType: "image/jpeg",
      previewUrl: jpegDataUrl,
    };
  } catch {
    const base64 = dataUrl.split(",")[1] ?? "";
    return {
      base64,
      mimeType: file.type || "image/jpeg",
      previewUrl: dataUrl,
    };
  }
}

export function MealPhotoAnalyzerModal({
  onConfirmEntry,
  onClose,
}: MealPhotoAnalyzerModalProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("image/jpeg");
  const [userHint, setUserHint] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzedMealPhotoResult | null>(null);
  const [modelUsed, setModelUsed] = useState<string | null>(null);

  // Champs modifiables avant validation
  const [editTitle, setEditTitle] = useState("");
  const [editKcal, setEditKcal] = useState("");
  const [editP, setEditP] = useState("");
  const [editGm, setEditGm] = useState("");
  const [editGe, setEditGe] = useState("");
  const [editL, setEditL] = useState("");

  const syncKcalFromMacros = (nextP: string, nextGm: string, nextGe: string, nextL: string) => {
    const p = Math.max(0, Number(nextP.replace(",", ".")) || 0);
    const gm = Math.max(0, Number(nextGm.replace(",", ".")) || 0);
    const ge = Math.max(0, Number(nextGe.replace(",", ".")) || 0);
    const l = Math.max(0, Number(nextL.replace(",", ".")) || 0);
    setEditKcal(String(Math.round(4 * (p + gm + ge) + 9 * l)));
  };

  const handleFileSelected = async (file?: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setAnalysis(null);
    try {
      const compressed = await compressImageFile(file);
      setPreviewUrl(compressed.previewUrl);
      setImageBase64(compressed.base64);
      setMimeType(compressed.mimeType);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erreur de chargement de l'image."
      );
    }
  };

  const handleAnalyze = async () => {
    if (!imageBase64) return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/nutrition/analyze-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          userHint,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        modelUsed?: string;
        analysis?: AnalyzedMealPhotoResult;
      };
      if (!res.ok || !data.ok || !data.analysis) {
        setErrorMsg(data.error || "Échec de l'analyse par l'IA.");
        return;
      }
      setAnalysis(data.analysis);
      setModelUsed(data.modelUsed ?? null);
      setEditTitle(data.analysis.mealTitle);
      setEditKcal(String(Math.round(data.analysis.totalKcal)));
      setEditP(String(data.analysis.proteinG));
      setEditGm(String(data.analysis.carbsMealG));
      setEditGe(String(data.analysis.carbsEffortG));
      setEditL(String(data.analysis.fatG));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erreur réseau lors de l'analyse."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleValidateMacros = () => {
    onConfirmEntry({
      label: editTitle.trim() || "Repas (photo IA)",
      proteinG: Math.max(0, Number(editP) || 0),
      carbsMealG: Math.max(0, Number(editGm) || 0),
      carbsEffortG: Math.max(0, Number(editGe) || 0),
      fatG: Math.max(0, Number(editL) || 0),
      directKcal: 0,
    });
    onClose();
  };

  const handleValidateKcalOnly = () => {
    onConfirmEntry({
      label: `${editTitle.trim() || "Repas (photo IA)"} (kcal)`,
      proteinG: 0,
      carbsMealG: 0,
      carbsEffortG: 0,
      fatG: 0,
      directKcal: Math.max(0, Math.round(Number(editKcal) || 0)),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* En-tête */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
              <Camera className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Analyser une assiette par photo (IA Vision)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Image compressée à la volée, jamais stockée en base SQLite.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Boutons capture / galerie */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
          />
          <input
            ref={libraryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
          />

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-700 transition hover:bg-sky-500/15 active:scale-[0.98] dark:text-sky-300"
            >
              <Camera className="h-4 w-4" />
              Prendre une photo
            </button>
            <button
              type="button"
              onClick={() => libraryInputRef.current?.click()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <ImagePlus className="h-4 w-4" />
              Choisir une image
            </button>
          </div>

          {/* Aperçu local + précision optionnelle */}
          {previewUrl && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Aperçu du repas"
                className="mx-auto max-h-52 rounded-lg object-contain"
              />

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Précision utile pour affiner (optionnel)
                </label>
                <input
                  type="text"
                  value={userHint}
                  onChange={(e) => setUserHint(e.target.value)}
                  placeholder="Ex. 150g riz cuit, 1 c.à.s huile d'olive, skyr 0 %..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <button
                type="button"
                disabled={analyzing}
                onClick={() => void handleAnalyze()}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-sky-500 disabled:opacity-50"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Analyse en cours avec Gemini Vision...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {analysis ? "Relancer l'analyse" : "Analyser le contenu calorique"}
                  </>
                )}
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Résultat éditable */}
          {analysis && (
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Estimation détectée {modelUsed ? `(${modelUsed})` : ""}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    analysis.confidence === "élevée"
                      ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                      : analysis.confidence === "moyenne"
                      ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                      : "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                  }`}
                >
                  Confiance : {analysis.confidence}
                </span>
              </div>

              {analysis.items.length > 0 && (
                <div className="space-y-1 rounded-lg bg-white/80 p-2 text-[11px] dark:bg-slate-900/80">
                  {analysis.items.map((it, idx) => (
                    <div
                      key={`${it.name}-${idx}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-700 dark:text-slate-200">
                        {it.name}{" "}
                        <span className="text-slate-400">
                          (~{it.estimatedGrams} g)
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-slate-500">
                        {it.kcal} kcal (P:{it.proteinG} G:{it.carbsG} L:{it.fatG})
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {analysis.notes && (
                <p className="text-[11px] italic text-slate-600 dark:text-slate-300">
                  {analysis.notes}
                </p>
              )}

              {/* Champs éditables avant ajout */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <div className="col-span-2 sm:col-span-4">
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Libellé du repas
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Total kcal
                  </label>
                  <input
                    type="number"
                    value={editKcal}
                    onChange={(e) => setEditKcal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Prot (g)
                  </label>
                  <input
                    type="number"
                    value={editP}
                    onChange={(e) => {
                      setEditP(e.target.value);
                      syncKcalFromMacros(e.target.value, editGm, editGe, editL);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    G. repas (g)
                  </label>
                  <input
                    type="number"
                    value={editGm}
                    onChange={(e) => {
                      setEditGm(e.target.value);
                      syncKcalFromMacros(editP, e.target.value, editGe, editL);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    G. effort (g)
                  </label>
                  <input
                    type="number"
                    value={editGe}
                    onChange={(e) => {
                      setEditGe(e.target.value);
                      syncKcalFromMacros(editP, editGm, e.target.value, editL);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Lip (g)
                  </label>
                  <input
                    type="number"
                    value={editL}
                    onChange={(e) => {
                      setEditL(e.target.value);
                      syncKcalFromMacros(editP, editGm, editGe, e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleValidateMacros}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-500"
                >
                  <Check className="h-3.5 w-3.5" />
                  Ajouter avec macros (P/G/L)
                </button>
                <button
                  type="button"
                  onClick={handleValidateKcalOnly}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/12 px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300"
                >
                  <Flame className="h-3.5 w-3.5" />
                  Ajouter en calories ({editKcal || 0} kcal)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
