"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { OptionPicker } from "@/components/OptionPicker";
import {
  CATEGORY_COLOR_SWATCHES,
  CATEGORY_ICON_OPTIONS,
  CategoryIcon,
} from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import { CategoryDTO, CategoryType } from "@/lib/types";

export default function CategoriesPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [categories, setCategories] = useState<CategoryDTO[]>(
    () => getCachedApi<{ categories?: CategoryDTO[] }>("/api/categories?includeArchived=true")?.categories ?? []
  );
  const [loading, setLoading] = useState<boolean>(
    () => !getCachedApi("/api/categories?includeArchived=true")
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<CategoryType>("expense");
  const [showArchived, setShowArchived] = useState(false);

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryDTO | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<CategoryType>("expense");
  const [icon, setIcon] = useState("utensils");
  const [color, setColor] = useState("#5E48E8");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    const url = "/api/categories?includeArchived=true";
    const cached = getCachedApi<{ categories?: CategoryDTO[] }>(url);
    if (cached) {
      setCategories(cached.categories ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchJsonCached<{ categories?: CategoryDTO[]; error?: string }>(url);
      if (!res.ok) {
        setError(res.data?.error || "Gagal memuat daftar kategori.");
        return;
      }
      setCategories(res.data?.categories ?? []);
    } catch {
      if (!cached) {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories, refreshTick]);

  useEffect(() => {
    if (!modalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setModalOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const filteredCategories = useMemo(() => {
    return categories.filter(
      (c) => c.type === activeTab && (showArchived || !c.isArchived)
    );
  }, [categories, activeTab, showArchived]);

  const archivedCount = useMemo(
    () => categories.filter((c) => c.type === activeTab && c.isArchived).length,
    [categories, activeTab]
  );

  function openCreateModal() {
    setEditingCat(null);
    setName("");
    setType(activeTab);
    setIcon(activeTab === "income" ? "briefcase" : "utensils");
    setColor(activeTab === "income" ? "#5E48E8" : "#F97316");
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(cat: CategoryDTO) {
    setEditingCat(cat);
    setName(cat.name);
    setType(cat.type);
    setIcon(cat.icon);
    setColor(cat.color);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSaveCategory(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError("Nama kategori wajib diisi.");
      return;
    }

    setSaving(true);
    try {
      const url = editingCat
        ? `/api/categories/${editingCat.id}`
        : "/api/categories";
      const method = editingCat ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          type,
          icon,
          color,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setFormError(json?.error || "Gagal menyimpan kategori.");
        return;
      }

      setModalOpen(false);
      setActiveTab(type);
      setNotice(
        editingCat
          ? `Kategori "${name.trim()}" berhasil diperbarui.`
          : `Kategori "${name.trim()}" berhasil ditambahkan.`
      );
      triggerRefresh();
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArchive(cat: CategoryDTO) {
    setNotice(null);
    try {
      const res = await fetch(`/api/categories/${cat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: !cat.isArchived }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json?.error || "Gagal mengubah status arsip kategori.");
        return;
      }
      setNotice(
        !cat.isArchived
          ? `Kategori "${cat.name}" diarsipkan.`
          : `Kategori "${cat.name}" dipulihkan.`
      );
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleDeleteCategory(cat: CategoryDTO) {
    setNotice(null);
    const hasTx = (cat.transactionCount ?? 0) > 0;
    const confirmed = window.confirm(
      hasTx
        ? `Kategori "${cat.name}" dipakai pada ${cat.transactionCount} transaksi sehingga akan diarsipkan. Lanjutkan?`
        : `Hapus kategori "${cat.name}" secara permanen?`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/categories/${cat.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus kategori.");
        return;
      }
      setNotice(json?.message || "Kategori berhasil diperbarui.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Manajemen Kategori
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Atur kategori pengeluaran dan pemasukan untuk pengelompokan transaksi
            serta split item.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
          <span>Tambah Kategori</span>
        </button>
      </div>

      {/* Tabs + Show Archived */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Jenis kategori"
          className="inline-grid grid-cols-2 gap-1 rounded-lg bg-[#F3F4F6] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "expense"}
            onClick={() => setActiveTab("expense")}
            className={`min-h-[44px] rounded-md px-5 py-2 text-sm font-semibold transition-colors ${
              activeTab === "expense"
                ? "bg-white text-[#C2410C] shadow-xs"
                : "text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            Pengeluaran (
            {categories.filter((c) => c.type === "expense" && !c.isArchived).length}
            )
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "income"}
            onClick={() => setActiveTab("income")}
            className={`min-h-[44px] rounded-md px-5 py-2 text-sm font-semibold transition-colors ${
              activeTab === "income"
                ? "bg-white text-[#047857] shadow-xs"
                : "text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            Pemasukan (
            {categories.filter((c) => c.type === "income" && !c.isArchived).length}
            )
          </button>
        </div>

        <label className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-[#111827]">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4 rounded border-[#D1D5DB] accent-[#5E48E8]"
          />
          <span>Tampilkan arsip ({archivedCount})</span>
        </label>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-sm text-[#047857]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="flex h-8 w-8 items-center justify-center rounded text-[#047857] hover:bg-[#D1FAE5]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-sm text-[#C2410C]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadCategories}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div
          role="status"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memuat daftar kategori...
        </div>
      ) : filteredCategories.length === 0 ? (
        <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#111827]">
            Belum ada kategori {activeTab === "expense" ? "pengeluaran" : "pemasukan"}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Tambahkan kategori baru untuk mengelompokkan transaksi Anda.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Tambah Kategori</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCategories.map((cat) => (
            <article
              key={cat.id}
              className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${
                cat.isArchived
                  ? "border-[#EAECF0] bg-[#F8F9FB]"
                  : "border-[#EAECF0] bg-white"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white"
                  style={{ backgroundColor: cat.color }}
                >
                  <CategoryIcon name={cat.icon} className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#111827]">
                    {cat.name}
                  </p>
                  <p className="text-xs text-[#6B7280]">
                    {cat.transactionCount ?? 0} transaksi
                    {cat.isArchived ? " (Arsip)" : ""}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditModal(cat)}
                  aria-label={`Edit kategori ${cat.name}`}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F8F9FB] hover:text-[#111827]"
                >
                  <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleArchive(cat)}
                  aria-label={
                    cat.isArchived
                      ? `Pulihkan kategori ${cat.name}`
                      : `Arsipkan kategori ${cat.name}`
                  }
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F8F9FB] hover:text-[#111827]"
                >
                  {cat.isArchived ? (
                    <ArchiveRestore className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Archive className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
                {(cat.transactionCount ?? 0) === 0 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat)}
                    aria-label={`Hapus kategori ${cat.name}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-[#C2410C] hover:bg-[#FFF7ED]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Kategori */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cat-modal-title"
            className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <h2
                id="cat-modal-title"
                className="text-lg font-bold text-[#111827]"
              >
                {editingCat ? "Edit Kategori" : "Tambah Kategori Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveCategory}
              className="flex-1 space-y-4 overflow-y-auto p-5"
              noValidate
            >
              <div>
                <label
                  htmlFor="cat-name"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Nama Kategori
                </label>
                <input
                  id="cat-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Kopi & Jajan, Parkir, Dividen"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              {!editingCat && (
                <div>
                  <label
                    htmlFor="cat-type"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Jenis Kategori
                  </label>
                  <OptionPicker
                    id="cat-type"
                    title="Jenis Kategori"
                    value={type}
                    onChange={(val) => setType(val as CategoryType)}
                    options={[
                      {
                        value: "expense",
                        label: "Pengeluaran",
                        dotColor: "#C2410C",
                      },
                      {
                        value: "income",
                        label: "Pemasukan",
                        dotColor: "#047857",
                      },
                    ]}
                  />
                </div>
              )}

              <div>
                <span className="mb-1.5 block text-sm font-medium text-[#111827]">
                  Warna Penanda
                </span>
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      aria-label={`Pilih warna ${swatch}`}
                      aria-pressed={color === swatch}
                      className={`h-9 w-9 rounded-lg border-2 transition-transform ${
                        color === swatch
                          ? "scale-105 border-[#111827]"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-sm font-medium text-[#111827]">
                  Ikon Kategori
                </span>
                <div className="grid grid-cols-6 gap-2">
                  {CATEGORY_ICON_OPTIONS.map((opt) => {
                    const selected = icon === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setIcon(opt.key)}
                        aria-label={opt.label}
                        aria-pressed={selected}
                        title={opt.label}
                        className={`flex h-11 items-center justify-center rounded-lg border transition-colors ${
                          selected
                            ? "border-[#5E48E8] bg-[#F3F1FF] text-[#4C37D6]"
                            : "border-[#EAECF0] bg-white text-[#6B7280] hover:bg-[#F8F9FB]"
                        }`}
                      >
                        <CategoryIcon name={opt.key} className="h-4 w-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#F3F4F6] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
