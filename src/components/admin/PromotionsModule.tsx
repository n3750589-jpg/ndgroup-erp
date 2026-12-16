import React, { useState, useEffect } from 'react';
import { Tag, Plus, Calendar, Percent, CheckCircle2, AlertCircle } from 'lucide-react';
import { Promotion, QtyDiscountRule, Category, Product } from '../../types';
import {
  fetchPromotions,
  createPromotion,
  fetchQtyDiscounts,
  createQtyDiscount,
  updateQtyDiscount,
  deleteQtyDiscount,
  fetchCategories,
  fetchProducts,
} from '../../services/api';

export const PromotionsModule: React.FC = () => {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [newPromo, setNewPromo] = useState({
    title: '',
    code: '',
    discountType: 'percent' as 'percent' | 'fixed',
    discountValue: 10,
    minOrderAmount: 2000000,
    startDate: '2026-08-01',
    endDate: '2026-08-31',
  });

  useEffect(() => {
    fetchPromotions().then((p) => setPromotions(p));
  }, []);

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPromo.title || !newPromo.code) return;
    const created = await createPromotion(newPromo);
    setPromotions([created, ...promotions]);
    setShowModal(false);
    setNewPromo({
      title: '',
      code: '',
      discountType: 'percent',
      discountValue: 10,
      minOrderAmount: 2000000,
      startDate: '2026-08-01',
      endDate: '2026-08-31',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Tag className="w-6 h-6 text-rose-600" />
            <span>Aksiya va Chegirmalar Boshqaruvi</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Ulgurji B2B va chakana xaridlar uchun aksiyalar, promokodlar va maxsus volume-discounts qoidalari.
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-md shadow-rose-600/20 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi Aksiya / Skidka Yaratish</span>
        </button>
      </div>

      <QtyDiscountsPanel />

      {/* Active Promos Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {promotions.map((p) => (
          <div key={p.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 relative hover:border-rose-300 transition-colors">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-black bg-rose-100 text-rose-800 px-2.5 py-1 rounded-xl border border-rose-200">
                🏷️ {p.code}
              </span>
              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                Aktiv
              </span>
            </div>

            <div className="font-extrabold text-slate-900 text-sm">{p.title}</div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs space-y-1">
              <div className="text-slate-600">
                Chegirma Qiymati:{' '}
                <span className="font-black text-rose-700 text-sm">
                  {p.discountType === 'percent' ? `${p.discountValue}%` : `${p.discountValue.toLocaleString()} UZS`}
                </span>
              </div>
              <div className="text-slate-500 text-[11px]">
                Minimal buyurtma summasi:{' '}
                <span className="font-bold text-slate-800">{p.minOrderAmount.toLocaleString()} UZS</span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono pt-2 border-t border-slate-100">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{p.startDate} — {p.endDate}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Add Promo Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-4">
            <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <Tag className="w-5 h-5 text-rose-600" />
              <span>Yangi Aksiya yoki Skidka Yaratish</span>
            </h3>

            <form onSubmit={handleSavePromo} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 font-bold mb-1">Aksiya Sarlavhasi *</label>
                <input
                  type="text"
                  required
                  placeholder="Guruhli xarid uchun -5% chegirma"
                  value={newPromo.title}
                  onChange={(e) => setNewPromo({ ...newPromo, title: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-bold focus:outline-none focus:border-rose-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Promokod / Kod *</label>
                  <input
                    type="text"
                    required
                    placeholder="BULK2026"
                    value={newPromo.code}
                    onChange={(e) => setNewPromo({ ...newPromo, code: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-mono font-bold focus:outline-none focus:border-rose-600"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-bold mb-1">Chegirma Turi *</label>
                  <select
                    value={newPromo.discountType}
                    onChange={(e) => setNewPromo({ ...newPromo, discountType: e.target.value as any })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-bold focus:outline-none focus:border-rose-600"
                  >
                    <option value="percent">Foiz (%) Chegirma</option>
                    <option value="fixed">Aniq Summa (UZS) Chegirma</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Chegirma Qiymati *</label>
                  <input
                    type="number"
                    required
                    value={newPromo.discountValue}
                    onChange={(e) => setNewPromo({ ...newPromo, discountValue: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-black text-rose-700 focus:outline-none focus:border-rose-600"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-bold mb-1">Min. Buyurtma Summasi (UZS)</label>
                  <input
                    type="number"
                    value={newPromo.minOrderAmount}
                    onChange={(e) => setNewPromo({ ...newPromo, minOrderAmount: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-bold focus:outline-none focus:border-rose-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Boshlanish Sanasi</label>
                  <input
                    type="date"
                    value={newPromo.startDate}
                    onChange={(e) => setNewPromo({ ...newPromo, startDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-bold focus:outline-none focus:border-rose-600"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-bold mb-1">Tugash Sanasi</label>
                  <input
                    type="date"
                    value={newPromo.endDate}
                    onChange={(e) => setNewPromo({ ...newPromo, endDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-slate-900 font-bold focus:outline-none focus:border-rose-600"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-200 text-slate-700 font-bold hover:bg-slate-300"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 shadow-md shadow-rose-600/20"
                >
                  Aksiyani Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};


/** Qo'lda kiritiladigan miqdor chegirmalari: kategoriya / brend / mahsulot + minimal miqdor + foiz */
const QtyDiscountsPanel: React.FC = () => {
  const [rules, setRules] = useState<QtyDiscountRule[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const empty = { title: '', scope: 'category' as QtyDiscountRule['scope'], targetIds: [] as string[], minQty: 20, unitLabel: 'kg', percent: 3, startDate: '', endDate: '', active: true };
  const [form, setForm] = useState(empty);

  useEffect(() => {
    fetchQtyDiscounts().then(setRules).catch(() => setRules([]));
    fetchCategories().then(setCategories).catch(() => setCategories([]));
    fetchProducts().then(setProducts).catch(() => setProducts([]));
  }, []);

  const brands = Array.from(new Set(products.map((p) => String(p.brand || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  const options: { id: string; label: string }[] =
    form.scope === 'category'
      ? categories.map((c) => ({ id: c.id, label: c.nameUz }))
      : form.scope === 'brand'
      ? brands.map((b) => ({ id: b, label: b }))
      : products.map((p) => ({ id: p.id, label: `${p.nameUz}${p.unit ? ' · ' + p.unit : ''}` }));
  const shown = options.filter((o) => !filter.trim() || o.label.toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 300);
  const labelOf = (r: QtyDiscountRule, id: string) =>
    r.scope === 'category'
      ? categories.find((c) => c.id === id)?.nameUz || id
      : r.scope === 'product'
      ? products.find((p) => p.id === id)?.nameUz || id
      : id;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const payload = { ...form, minQty: Number(form.minQty), percent: Number(form.percent) };
      if (editId) {
        const u = await updateQtyDiscount(editId, payload);
        setRules((prev) => prev.map((x) => (x.id === u.id ? u : x)));
        setMsg(`"${u.title}" yangilandi.`);
      } else {
        const c = await createQtyDiscount(payload);
        setRules((prev) => [c, ...prev]);
        setMsg(`"${c.title}" qo'shildi.`);
      }
      setForm(empty);
      setEditId(null);
      setFilter('');
    } catch (e: any) {
      setMsg('Xatolik: ' + (e?.message || "saqlab bo'lmadi"));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (r: QtyDiscountRule) => {
    try {
      const u = await updateQtyDiscount(r.id, { active: !r.active });
      setRules((prev) => prev.map((x) => (x.id === u.id ? u : x)));
    } catch (e: any) {
      setMsg('Xatolik: ' + (e?.message || ''));
    }
  };

  const remove = async (r: QtyDiscountRule) => {
    if (!window.confirm(`"${r.title}" chegirmasini o'chirasizmi?`)) return;
    try {
      await deleteQtyDiscount(r.id);
      setRules((prev) => prev.filter((x) => x.id !== r.id));
    } catch (e: any) {
      setMsg('Xatolik: ' + (e?.message || ''));
    }
  };

  const inp = 'w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-rose-500';
  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      <div>
        <h3 className="text-base font-black text-slate-900">🎁 Miqdor chegirmalari (qo'lda)</h3>
        <p className="text-xs text-slate-500 mt-1">
          Masalan: «Semichka 20 kg dan −3%», «Brando 4 korobka dan −3%». Miqdor mahsulotning o'z birligida (kg, korobka, dona) savatdagi jami
          bo'yicha hisoblanadi. Chegirma mijoz panelida ko'rinadi va buyurtmada server o'zi hisoblaydi.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
        <div className="space-y-2">
          <label className="block text-[11px] font-bold text-slate-600">
            Nomi (mijozga ko'rinadi)
            <input className={inp} value={form.title} maxLength={80} placeholder="Semichka 20 kg dan" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-[11px] font-bold text-slate-600">
              Min. miqdor
              <input type="number" min={0} step="any" className={inp} value={form.minQty} onChange={(e) => setForm({ ...form, minQty: e.target.value as any })} />
            </label>
            <label className="block text-[11px] font-bold text-slate-600">
              Birlik
              <select className={inp} value={form.unitLabel} onChange={(e) => setForm({ ...form, unitLabel: e.target.value })}>
                <option value="kg">kg</option>
                <option value="korobka">korobka</option>
                <option value="dona">dona</option>
                <option value="qop">qop</option>
                <option value="blok">blok</option>
              </select>
            </label>
            <label className="block text-[11px] font-bold text-slate-600">
              Chegirma %
              <input type="number" min={0} max={50} step="any" className={inp} value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value as any })} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] font-bold text-slate-600">
              Boshlanishi (ixtiyoriy)
              <input type="date" className={inp} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </label>
            <label className="block text-[11px] font-bold text-slate-600">
              Tugashi (ixtiyoriy)
              <input type="date" className={inp} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </label>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex gap-1.5">
            {(['category', 'brand', 'product'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setForm({ ...form, scope: s, targetIds: [] });
                  setFilter('');
                }}
                className={`flex-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  form.scope === s ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {s === 'category' ? 'Kategoriya' : s === 'brand' ? 'Brend' : 'Mahsulot'}
              </button>
            ))}
          </div>
          <input className={inp} placeholder="Qidirish…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-lg p-1.5 space-y-0.5">
            {shown.length === 0 && <div className="text-[11px] text-slate-400 p-1">Ro'yxat bo'sh</div>}
            {shown.map((o) => (
              <label key={o.id} className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 px-1 py-0.5 rounded hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-rose-600"
                  checked={form.targetIds.includes(o.id)}
                  onChange={() =>
                    setForm({
                      ...form,
                      targetIds: form.targetIds.includes(o.id) ? form.targetIds.filter((x) => x !== o.id) : [...form.targetIds, o.id],
                    })
                  }
                />
                <span className="truncate">{o.label}</span>
              </label>
            ))}
          </div>
          <div className="text-[11px] text-slate-500">Tanlangan: {form.targetIds.length} ta</div>
        </div>
        <div className="md:col-span-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={save}
            className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
          >
            {editId ? 'Saqlash' : "+ Chegirma qo'shish"}
          </button>
          {editId && (
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setForm(empty);
              }}
              className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 cursor-pointer"
            >
              Bekor qilish
            </button>
          )}
          {msg && <span className="text-xs font-semibold text-slate-700">{msg}</span>}
        </div>
      </div>

      {rules.length === 0 ? (
        <div className="text-xs text-slate-400">Hozircha chegirma yo'q.</div>
      ) : (
        <div className="space-y-2">
          {rules.map((r) => (
            <div key={r.id} className={`border rounded-xl p-3 flex flex-wrap items-center gap-3 ${r.active ? 'border-slate-200' : 'border-slate-200 opacity-60'}`}>
              <span className="text-lg font-black text-rose-600 w-14">−{r.percent}%</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-slate-900">{r.title}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {r.minQty} {r.unitLabel} dan · {r.scope === 'category' ? 'Kategoriya' : r.scope === 'brand' ? 'Brend' : 'Mahsulot'}:{' '}
                  {r.targetIds.map((id) => labelOf(r, id)).join(', ')}
                  {r.startDate || r.endDate ? ` · ${r.startDate || '…'} — ${r.endDate || '…'}` : ''}
                </div>
              </div>
              <button type="button" onClick={() => toggle(r)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${r.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                {r.active ? 'Faol' : "O'chiq"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditId(r.id);
                  setForm({ title: r.title, scope: r.scope, targetIds: r.targetIds, minQty: r.minQty, unitLabel: r.unitLabel, percent: r.percent, startDate: r.startDate || '', endDate: r.endDate || '', active: r.active });
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-300 cursor-pointer"
              >
                Tahrirlash
              </button>
              <button type="button" onClick={() => remove(r)} className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-rose-300 text-rose-700 cursor-pointer">
                O'chirish
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
