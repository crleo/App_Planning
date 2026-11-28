"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bike,
  Footprints,
  Waves,
  Package,
  Plus,
  Archive,
  RotateCcw,
  Pencil,
  Trash2,
  Check,
  X,
  AlertTriangle,
  Loader2,
  Wrench,
} from "lucide-react";
import type { GearCategory, GearRow, GearStatus } from "@/db/schema";

const CATEGORY_META: Record<
  GearCategory,
  {
    label: string;
    shortLabel: string;
    defaultMaxKm: number | null;
    badgeClass: string;
    icon: typeof Footprints;
  }
> = {
  running_shoes: {
    label: "Chaussures CAP",
    shortLabel: "Chaussures",
    defaultMaxKm: 700,
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: Footprints,
  },
  bike: {
    label: "Vélo",
    shortLabel: "Vélos",
    defaultMaxKm: 5000,
    badgeClass: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    icon: Bike,
  },
  wetsuit: {
    label: "Natation / Combi",
    shortLabel: "Natation",
    defaultMaxKm: null,
    badgeClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
    icon: Waves,
  },
  other: {
    label: "Autre matériel",
    shortLabel: "Autre",
    defaultMaxKm: null,
    badgeClass: "border-slate-400/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    icon: Package,
  },
};

interface GearFormState {
  name: string;
  category: GearCategory;
  brand: string;
  distanceKm: string;
  maxDistanceKm: string;
  purchaseDate: string;
  notes: string;
}

const EMPTY_FORM: GearFormState = {
  name: "",
  category: "running_shoes",
  brand: "",
  distanceKm: "0",
  maxDistanceKm: "700",
  purchaseDate: "",
  notes: "",
};

function formatKm(km: number): string {
  const rounded = Math.round(km * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded.toLocaleString("fr-FR")}` : rounded.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function GearView() {
  const [items, setItems] = useState<GearRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<GearStatus>("active");
  const [categoryFilter, setCategoryFilter] = useState<GearCategory | "all">("all");

  // Formulaire création / édition complète
  const [showForm, setShowForm] = useState(false);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [form, setForm] = useState<GearFormState>(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);

  // Édition rapide des km sur une carte
  const [kmEditId, setKmEditId] = useState<number | null>(null);
  const [kmExactInput, setKmExactInput] = useState("");
  const [kmAddInput, setKmAddInput] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const fetchGear = async () => {
    try {
      setError(null);
      const res = await fetch("/api/gear", { cache: "no-store" });
      const data = (await res.json()) as { ok: boolean; items?: GearRow[]; error?: string };
      if (!data.ok) throw new Error(data.error ?? "Impossible de charger le matériel.");
      setItems(data.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchGear();
  }, []);

  const stats = useMemo(() => {
    const active = items.filter((i) => i.status === "active");
    const retired = items.filter((i) => i.status === "retired");
    const activeRunKm = active
      .filter((i) => i.category === "running_shoes")
      .reduce((acc, i) => acc + i.distanceKm, 0);
    const activeBikeKm = active
      .filter((i) => i.category === "bike")
      .reduce((acc, i) => acc + i.distanceKm, 0);
    const wearAlerts = active.filter(
      (i) => i.maxDistanceKm && i.maxDistanceKm > 0 && i.distanceKm >= i.maxDistanceKm * 0.85
    ).length;
    return {
      activeCount: active.length,
      retiredCount: retired.length,
      activeRunKm,
      activeBikeKm,
      wearAlerts,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (item.status !== statusFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      return true;
    });
  }, [items, statusFilter, categoryFilter]);

  const openCreateForm = () => {
    setEditingItemId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEditForm = (item: GearRow) => {
    setEditingItemId(item.id);
    setForm({
      name: item.name,
      category: item.category,
      brand: item.brand ?? "",
      distanceKm: String(item.distanceKm),
      maxDistanceKm: item.maxDistanceKm ? String(item.maxDistanceKm) : "",
      purchaseDate: item.purchaseDate ?? "",
      notes: item.notes ?? "",
    });
    setShowForm(true);
  };

  const handleCategoryChange = (nextCat: GearCategory) => {
    setForm((prev) => {
      const nextDefault = CATEGORY_META[nextCat].defaultMaxKm;
      const shouldUpdateMax = !editingItemId;
      return {
        ...prev,
        category: nextCat,
        maxDistanceKm: shouldUpdateMax
          ? nextDefault !== null
            ? String(nextDefault)
            : ""
          : prev.maxDistanceKm,
      };
    });
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSavingForm(true);
    setError(null);

    try {
      const payload = {
        name: form.name.trim(),
        category: form.category,
        brand: form.brand.trim() || null,
        distanceKm: Math.max(0, Number(form.distanceKm.replace(",", ".")) || 0),
        maxDistanceKm:
          form.maxDistanceKm.trim() && Number(form.maxDistanceKm.replace(",", ".")) > 0
            ? Number(form.maxDistanceKm.replace(",", "."))
            : null,
        purchaseDate: form.purchaseDate.trim() || null,
        notes: form.notes.trim() || null,
      };

      const url = editingItemId ? `/api/gear/${editingItemId}` : "/api/gear";
      const method = editingItemId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok: boolean; item?: GearRow; error?: string };
      if (!data.ok || !data.item) throw new Error(data.error ?? "Erreur d'enregistrement.");

      if (editingItemId) {
        setItems((prev) => prev.map((it) => (it.id === editingItemId ? data.item! : it)));
      } else {
        setItems((prev) => [data.item!, ...prev]);
        setStatusFilter("active");
      }
      setShowForm(false);
      setEditingItemId(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur d'enregistrement.");
    } finally {
      setSavingForm(false);
    }
  };

  const openKmEditor = (item: GearRow) => {
    setKmEditId(item.id);
    setKmExactInput(String(item.distanceKm));
    setKmAddInput("");
  };

  const saveKmUpdate = async (item: GearRow, nextKm: number) => {
    const cleanKm = Math.max(0, Math.round(nextKm * 10) / 10);
    setBusyId(item.id);
    setError(null);
    try {
      const res = await fetch(`/api/gear/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ distanceKm: cleanKm }),
      });
      const data = (await res.json()) as { ok: boolean; item?: GearRow; error?: string };
      if (!data.ok || !data.item) throw new Error(data.error ?? "Erreur mise à jour des km.");
      setItems((prev) => prev.map((it) => (it.id === item.id ? data.item! : it)));
      setKmEditId(null);
      setKmAddInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur mise à jour.");
    } finally {
      setBusyId(null);
    }
  };

  const toggleStatus = async (item: GearRow) => {
    const nextStatus: GearStatus = item.status === "active" ? "retired" : "active";
    setBusyId(item.id);
    setError(null);
    try {
      const res = await fetch(`/api/gear/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { ok: boolean; item?: GearRow; error?: string };
      if (!data.ok || !data.item) throw new Error(data.error ?? "Erreur changement de statut.");
      setItems((prev) => prev.map((it) => (it.id === item.id ? data.item! : it)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur changement de statut.");
    } finally {
      setBusyId(null);
    }
  };

  const deleteGear = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/gear/${id}`, { method: "DELETE" });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!data.ok) throw new Error(data.error ?? "Erreur suppression.");
      setItems((prev) => prev.filter((it) => it.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur suppression.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* En-tête + bouton d'ajout */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Suivi du matériel
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Suivez le kilométrage de vos chaussures, vélos et équipements, et archivez le matériel au placard.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-400 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>Ajouter un matériel</span>
        </button>
      </div>

      {/* KPIs rapides */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">En service</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {stats.activeCount}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            {stats.retiredCount} au placard
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Chaussures CAP</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatKm(stats.activeRunKm)} <span className="text-sm font-medium">km</span>
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">Total paires actives</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Vélos</p>
          <p className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {formatKm(stats.activeBikeKm)} <span className="text-sm font-medium">km</span>
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">Total vélos actifs</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Alertes usure</p>
          <p
            className={`mt-1 text-2xl font-bold ${
              stats.wearAlerts > 0
                ? "text-amber-600 dark:text-amber-400"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {stats.wearAlerts}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">Seuil &ge; 85% atteint</p>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Formulaire ajout / modification */}
      {showForm && (
        <form
          onSubmit={handleSubmitForm}
          className="space-y-4 rounded-2xl border border-sky-500/40 bg-white p-4 shadow-sm sm:p-5 dark:bg-slate-900/95"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {editingItemId ? "Modifier le matériel" : "Nouveau matériel"}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingItemId(null);
              }}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Nom / Modèle *
              </label>
              <input
                type="text"
                required
                placeholder="ex. Nike Vaporfly 3, Canyon Ultimate..."
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Catégorie
              </label>
              <select
                value={form.category}
                onChange={(e) => handleCategoryChange(e.target.value as GearCategory)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-white"
              >
                <option value="running_shoes">Chaussures course à pied</option>
                <option value="bike">Vélo (route, gravel, HT, VTT)</option>
                <option value="wetsuit">Natation / Combinaison</option>
                <option value="other">Autre équipement</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Marque
              </label>
              <input
                type="text"
                placeholder="ex. Hoka, Asics, Specialized..."
                value={form.brand}
                onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Kilométrage actuel (km)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={form.distanceKm}
                onChange={(e) => setForm((p) => ({ ...p, distanceKm: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Objectif / seuil d&apos;usure (km, optionnel)
              </label>
              <input
                type="number"
                step="10"
                min="0"
                placeholder="ex. 700 pour chaussures"
                value={form.maxDistanceKm}
                onChange={(e) => setForm((p) => ({ ...p, maxDistanceKm: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Date d&apos;achat (optionnel)
              </label>
              <input
                type="date"
                value={form.purchaseDate}
                onChange={(e) => setForm((p) => ({ ...p, purchaseDate: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Notes (entretien, usage, pneus, semelles...)
            </label>
            <input
              type="text"
              placeholder="ex. Compétitions & fractionné, chaîne changée à 3000 km..."
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingItemId(null);
              }}
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingForm}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-400 disabled:opacity-60"
            >
              {savingForm && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{editingItemId ? "Enregistrer" : "Ajouter"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filtres Statut (En service / Au placard) + Catégorie */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <button
            type="button"
            onClick={() => setStatusFilter("active")}
            className={`rounded-lg px-3 py-1.5 font-medium transition ${
              statusFilter === "active"
                ? "bg-sky-500 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            En service ({stats.activeCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("retired")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              statusFilter === "retired"
                ? "bg-slate-700 text-white shadow-sm dark:bg-slate-600"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            Au placard ({stats.retiredCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "Tous" },
              { id: "running_shoes", label: "Chaussures" },
              { id: "bike", label: "Vélos" },
              { id: "wetsuit", label: "Natation" },
              { id: "other", label: "Autre" },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                categoryFilter === cat.id
                  ? "border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Liste des équipements */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/90">
          <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
          Chargement du matériel...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-700 dark:bg-slate-900/60">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {statusFilter === "active"
              ? "Aucun matériel en service dans cette catégorie."
              : "Aucun matériel mis au placard."}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {statusFilter === "active"
              ? "Ajoutez vos chaussures de course à pied, votre vélo ou vos accessoires pour suivre leur usure."
              : "Lorsque vous retirez une paire de chaussures ou un vélo, il apparaîtra ici avec son kilométrage final."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredItems.map((item) => {
            const meta = CATEGORY_META[item.category] ?? CATEGORY_META.other;
            const Icon = meta.icon;
            const wearPct =
              item.maxDistanceKm && item.maxDistanceKm > 0
                ? Math.min(100, Math.round((item.distanceKm / item.maxDistanceKm) * 100))
                : null;
            const isWearWarning = wearPct !== null && wearPct >= 85;
            const isWearCritical = wearPct !== null && wearPct >= 100;
            const isEditingKm = kmEditId === item.id;
            const isBusy = busyId === item.id;

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-4 rounded-2xl border bg-white p-4 shadow-sm transition dark:bg-slate-900/90 ${
                  item.status === "retired"
                    ? "border-slate-200/80 opacity-85 dark:border-slate-800/80"
                    : isWearCritical
                    ? "border-rose-500/40 dark:border-rose-500/40"
                    : isWearWarning
                    ? "border-amber-500/40 dark:border-amber-500/40"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                {/* Haut de carte */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${meta.badgeClass}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {item.name}
                          </h3>
                          {item.brand && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {item.brand}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {meta.label}
                          {item.purchaseDate ? ` • Achat : ${item.purchaseDate}` : ""}
                          {item.retiredAt ? ` • Au placard depuis ${item.retiredAt}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                        {formatKm(item.distanceKm)}{" "}
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          km
                        </span>
                      </div>
                      {item.maxDistanceKm && (
                        <div className="text-[10px] text-slate-400">
                          / {formatKm(item.maxDistanceKm)} km
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Barre d'usure */}
                  {wearPct !== null && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                          {isWearWarning && (
                            <AlertTriangle
                              className={`h-3.5 w-3.5 ${
                                isWearCritical ? "text-rose-500" : "text-amber-500"
                              }`}
                            />
                          )}
                          Usure estimée
                        </span>
                        <span
                          className={`font-semibold ${
                            isWearCritical
                              ? "text-rose-600 dark:text-rose-400"
                              : isWearWarning
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {wearPct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          style={{ width: `${wearPct}%` }}
                          className={`h-full rounded-full transition-all ${
                            isWearCritical
                              ? "bg-rose-500"
                              : isWearWarning
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  {item.notes && (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
                      {item.notes}
                    </p>
                  )}

                  {/* Panneau d'édition rapide des km */}
                  {isEditingKm && (
                    <div className="space-y-2.5 rounded-xl border border-sky-500/35 bg-sky-500/5 p-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Définir le total (km)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={kmExactInput}
                              onChange={(e) => setKmExactInput(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void saveKmUpdate(
                                  item,
                                  Number(kmExactInput.replace(",", ".")) || 0
                                )
                              }
                              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-sky-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-400 disabled:opacity-50"
                              title="Appliquer ce total"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Ajouter une sortie (+ km)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="ex. 12.5"
                              value={kmAddInput}
                              onChange={(e) => setKmAddInput(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={isBusy || !kmAddInput.trim()}
                              onClick={() => {
                                const delta = Number(kmAddInput.replace(",", "."));
                                if (!Number.isNaN(delta)) {
                                  void saveKmUpdate(item, item.distanceKm + delta);
                                }
                              }}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              km
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setKmEditId(null)}
                          className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                        >
                          Fermer
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Actions bas de carte */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => (isEditingKm ? setKmEditId(null) : openKmEditor(item))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-300"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Modifier km</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void toggleStatus(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:bg-slate-800"
                      title={
                        item.status === "active"
                          ? "Mettre ce matériel au placard"
                          : "Remettre ce matériel en service"
                      }
                    >
                      {item.status === "active" ? (
                        <>
                          <Archive className="h-3.5 w-3.5" />
                          <span>Au placard</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Réactiver</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-300 dark:hover:text-white"
                      title="Modifier les détails"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                    </button>

                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void deleteGear(item.id)}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          Non
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-500 transition hover:border-rose-400 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-400 dark:hover:text-rose-400"
                        title="Supprimer définitivement"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
