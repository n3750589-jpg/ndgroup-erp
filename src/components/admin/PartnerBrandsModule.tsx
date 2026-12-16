import React, { useState, useEffect, useRef } from 'react';
import {
  Award,
  Plus,
  Trash2,
  Edit3,
  Upload,
  Link2,
  CheckCircle2,
  X,
  Eye,
  EyeOff,
  ImageIcon,
  AlertTriangle,
} from 'lucide-react';
import { PartnerBrand, Category } from '../../types';
import {
  fetchCategories,
  fetchPartnerBrands,
  createPartnerBrand,
  updatePartnerBrand,
  deletePartnerBrand,
} from '../../services/api';

function resizeImageFileToDataUrl(file: File, maxSize = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Rasm formati qo'llab-quvvatlanmaydi"));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas yaratib bo\'lmadi'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const PartnerBrandsModule: React.FC = () => {
  const [brands, setBrands] = useState<PartnerBrand[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingBrand, setEditingBrand] = useState<PartnerBrand | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [activeInput, setActiveInput] = useState(true);
  const [categoryIdsInput, setCategoryIdsInput] = useState<string[]>([]);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    loadBrands();
  }, []);

  const loadBrands = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [list, cats] = await Promise.all([fetchPartnerBrands(), fetchCategories().catch(() => [])]);
      setBrands(list);
      setAllCategories(cats || []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Hamkor brendlarni yuklab bo'lmadi");
    } finally {
      setIsLoading(false);
    }
  };

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const openCreateModal = () => {
    setEditingBrand(null);
    setNameInput('');
    setLogoUrlInput('');
    setActiveInput(true);
    setCategoryIdsInput([]);
    setCategoryFilter('');
    setModalError(null);
    setPreviewFailed(false);
    setShowModal(true);
  };

  const openEditModal = (brand: PartnerBrand) => {
    setEditingBrand(brand);
    setNameInput(brand.name);
    setLogoUrlInput(brand.logoUrl);
    setActiveInput(brand.active !== false);
    setCategoryIdsInput(brand.categoryIds || []);
    setCategoryFilter('');
    setModalError(null);
    setPreviewFailed(false);
    setShowModal(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModalError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 320);
      setLogoUrlInput(dataUrl);
      setPreviewFailed(false);
    } catch (err: any) {
      setModalError(err?.message || "Rasmni qayta ishlab bo'lmadi");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const trimmedName = nameInput.trim();
    const trimmedLogo = logoUrlInput.trim();
    if (!trimmedName) {
      setModalError('Brend nomini kiriting.');
      return;
    }
    if (!trimmedLogo) {
      setModalError('Brend logotipini yuklang yoki URL manzilini kiriting.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingBrand) {
        const updated = await updatePartnerBrand(editingBrand.id, {
          name: trimmedName,
          logoUrl: trimmedLogo,
          active: activeInput,
          categoryIds: categoryIdsInput,
        });
        setBrands((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        notifySuccess(`"${updated.name}" brendi yangilandi`);
      } else {
        const created = await createPartnerBrand({
          name: trimmedName,
          logoUrl: trimmedLogo,
          active: activeInput,
          categoryIds: categoryIdsInput,
        });
        setBrands((prev) => [created, ...prev]);
        notifySuccess(`"${created.name}" hamkor brendlarga qo'shildi`);
      }
      setShowModal(false);
    } catch (err: any) {
      setModalError(err?.message || "Saqlashda xatolik yuz berdi");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (brand: PartnerBrand) => {
    try {
      const updated = await updatePartnerBrand(brand.id, { active: !brand.active });
      setBrands((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      notifySuccess(updated.active ? `"${updated.name}" faollashtirildi` : `"${updated.name}" yashirildi`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Holatni o'zgartirib bo'lmadi");
    }
  };

  const handleDelete = async (brand: PartnerBrand) => {
    try {
      await deletePartnerBrand(brand.id);
      setBrands((prev) => prev.filter((b) => b.id !== brand.id));
      notifySuccess(`"${brand.name}" o'chirildi`);
    } catch (err: any) {
      setErrorMsg(err?.message || "O'chirishda xatolik yuz berdi");
    }
  };

  return (
    <div className="space-y-4 p-1 max-w-6xl mx-auto font-sans text-xs">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center shrink-0">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900">Hamkor Brendlar</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Brend logotipi va nomini qo&apos;shing — mijozlar Telegram Mini App katalogida animatsiyali karusel ko&apos;rinishida ko&apos;radi.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {successMsg && (
            <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            onClick={openCreateModal}
            className="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi Brend Qo&apos;shish</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-2xl text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Brands Grid */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 font-semibold">
          Hamkor brendlar yuklanmoqda...
        </div>
      ) : brands.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Award className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="font-extrabold text-sm text-slate-900">Hozircha hamkor brendlar kiritilmagan</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              &quot;Yangi Brend Qo&apos;shish&quot; tugmasini bosib brend nomi va logotipini kiriting. Mijoz ilovasida karusel avtomatik tarzda ishga tushadi.
            </p>
          </div>
          <button
            onClick={openCreateModal}
            className="bg-[#111318] hover:bg-red-600 text-white font-bold px-5 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Birinchi brendni qo&apos;shish</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {brands.map((brand) => (
            <div
              key={brand.id}
              className={`bg-white border rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-xs transition-all ${
                brand.active ? 'border-slate-200 hover:border-red-300' : 'border-slate-200 opacity-65 bg-slate-50'
              }`}
            >
              <div className="space-y-3">
                <div className="aspect-[16/10] w-full rounded-xl bg-[#F7F8FA] border border-slate-100 flex items-center justify-center p-3 overflow-hidden">
                  <img
                    src={brand.logoUrl}
                    alt={brand.name}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-sm text-slate-900 truncate">{brand.name}</h3>
                  <span
                    className={`text-[10px] font-bold shrink-0 ${
                      brand.active ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {brand.active ? 'Faol' : 'Yashirilgan'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                  {brand.categoryIds && brand.categoryIds.length > 0
                    ? 'Kategoriyalar: ' +
                      brand.categoryIds
                        .map((id) => allCategories.find((c) => c.id === id)?.nameUz)
                        .filter(Boolean)
                        .join(', ')
                    : "Kategoriya ulanmagan — mahsulotdagi brend nomi bo'yicha"}
                </p>
              </div>

              <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                <button
                  onClick={() => handleToggleActive(brand)}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 px-2.5 rounded-xl text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  title={brand.active ? 'Karuseldan yashirish' : 'Karuselda ko\'rsatish'}
                >
                  {brand.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{brand.active ? 'Yashirish' : "Ko'rsatish"}</span>
                </button>
                <button
                  onClick={() => openEditModal(brand)}
                  className="bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 font-bold p-2 rounded-xl transition-colors cursor-pointer"
                  title="Tahrirlash"
                  aria-label="Tahrirlash"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(brand)}
                  className="bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 font-bold p-2 rounded-xl transition-colors cursor-pointer"
                  title="O'chirish"
                  aria-label="O'chirish"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div
          onClick={() => setShowModal(false)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Award className="w-5 h-5 text-red-600" />
                <span>{editingBrand ? 'Hamkor Brendni Tahrirlash' : "Yangi Hamkor Brend Qo'shish"}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-800 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Brend Nomi (*)</label>
                <input
                  type="text"
                  required
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Masalan: Coca-Cola, Nestlé, Hydrolife..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-bold focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-slate-700 font-bold">Brend Logotipi (*)</label>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 bg-[#111318] hover:bg-neutral-800 text-white font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-red-500" />
                    <span>Kompyuter / Telefondan yuklash</span>
                  </button>
                </div>

                <div className="relative flex items-center">
                  <Link2 className="w-4 h-4 absolute left-3 text-slate-400" />
                  <input
                    type="text"
                    value={logoUrlInput}
                    onChange={(e) => {
                      setLogoUrlInput(e.target.value);
                      setPreviewFailed(false);
                    }}
                    placeholder="Yoki logotip havolasini (https://...) kiriting"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-slate-900 font-mono text-[11px] focus:outline-none focus:border-red-600"
                  />
                </div>

                {/* Live Logo Preview */}
                <div className="h-28 rounded-2xl bg-[#F7F8FA] border border-slate-200 flex items-center justify-center p-3 overflow-hidden">
                  {logoUrlInput && !previewFailed ? (
                    <img
                      src={logoUrlInput}
                      alt={nameInput || 'Logotip'}
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewFailed(true)}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-slate-400 space-y-1">
                      <ImageIcon className="w-7 h-7 mx-auto" />
                      <div className="text-[11px] font-medium">
                        {previewFailed ? "Rasm manzilini yuklab bo'lmadi" : "Logotip bu yerda ko'rinadi"}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={activeInput}
                  onChange={(e) => setActiveInput(e.target.checked)}
                  className="w-4 h-4 accent-red-600 rounded"
                />
                <span className="font-bold text-slate-800">Klient panelidagi karuselda ko&apos;rsatish</span>
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 text-xs">
                    Ulangan kategoriyalar ({categoryIdsInput.length})
                  </span>
                  {categoryIdsInput.length > 0 && (
                    <button type="button" onClick={() => setCategoryIdsInput([])}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer">
                      Tozalash
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Mijoz shu brendni bosganda faqat belgilangan kategoriyalar mahsulotlari chiqadi.
                </p>
                <input
                  type="text"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  placeholder="Kategoriya qidirish…"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-red-500"
                />
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {allCategories.length === 0 ? (
                    <div className="p-3 text-[11px] text-slate-500">Kategoriyalar topilmadi (SalesDoctor sinxronlashini tekshiring).</div>
                  ) : (
                    allCategories
                      .filter((c) => !categoryFilter.trim() || c.nameUz.toLowerCase().includes(categoryFilter.trim().toLowerCase()))
                      .map((c) => {
                        const checked = categoryIdsInput.includes(c.id);
                        return (
                          <label key={c.id} className="flex items-center gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCategoryIdsInput((prev) =>
                                  checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                                )
                              }
                              className="w-4 h-4 accent-red-600"
                            />
                            <span className="font-semibold text-slate-800">{c.nameUz}</span>
                            {c.isHidden && <span className="ml-auto text-[10px] text-slate-400">yashirin</span>}
                          </label>
                        );
                      })
                  )}
                </div>
              </div>

              {modalError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 rounded-xl text-xs font-bold">
                  {modalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold shadow-sm cursor-pointer"
                >
                  {isSaving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
