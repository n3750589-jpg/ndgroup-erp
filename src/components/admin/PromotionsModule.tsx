import React, { useState, useEffect, useRef } from 'react';
import { Tag, Plus, Calendar, Percent, CheckCircle2, AlertCircle, RefreshCw, Gift } from 'lucide-react';
import {
  Promotion,
  QtyDiscountRule,
  QtyDiscountType,
  Category,
  Product,
  SalesDocConfigStatus,
  formatQtyThreshold,
  formatQtyRuleHeadline,
  getQtyRuleType,
} from '../../types';
import {
  fetchPromotions,
  createPromotion,
  fetchQtyDiscounts,
  createQtyDiscount,
  updateQtyDiscount,
  deleteQtyDiscount,
  fetchCategories,
  fetchProducts,
  fetchSalesDocConfig,
  syncSalesDocDiscounts,
} from '../../services/api';

const getDefaultPromoDates = () => {
  const start = new Date();
  const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
};

export const PromotionsModule: React.FC = () => {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [newPromo, setNewPromo] = useState(() => ({
    title: '',
    code: '',
    discountType: 'percent' as 'percent' | 'fixed',
    discountValue: 10,
    minOrderAmount: 2000000,
    ...getDefaultPromoDates(),
  }));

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
      ...getDefaultPromoDates(),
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
          onClick={() => {
            setNewPromo((prev) => ({ ...prev, ...getDefaultPromoDates() }));
            setShowModal(true);
          }}
          className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-md shadow-rose-600/20 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi promo-kod</span>
        </button>
      </div>

      <QtyDiscountsPanel />

      {/* Active Promos Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {promotions.map((p) => {
          const todayIso = new Date().toISOString().slice(0, 10);
          const isExpired = Boolean(p.endDate && todayIso > p.endDate);
          const isScheduled = Boolean(p.startDate && todayIso < p.startDate);
          const isLive = p.active && !isExpired && !isScheduled;
          return (
          <div key={p.id} className={`bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 relative hover:border-rose-300 transition-colors ${isLive ? '' : 'opacity-70'}`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-black bg-rose-100 text-rose-800 px-2.5 py-1 rounded-xl border border-rose-200">
                🏷️ {p.code}
              </span>
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full flex items-center gap-1 ${isLive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                {isLive ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {isLive ? 'Aktiv' : isExpired ? 'Muddati tugagan' : isScheduled ? 'Rejalashtirilgan' : "O'chiq"}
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
          );
        })}
      </div>

      {/* Add Promo Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-4">
            <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <Tag className="w-5 h-5 text-rose-600" />
              <span>Yangi promo-kod yaratish</span>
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
                  Promo-kodni saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};


/** SalesDoctor'dan sinxronlangan va qo'lda kiritiladigan chegirma/aksiyalar boshqaruvi */
const QtyDiscountsPanel: React.FC = () => {
  const [rules, setRules] = useState<QtyDiscountRule[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sdConfig, setSdConfig] = useState<SalesDocConfigStatus | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncingSd, setSyncingSd] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const formRef = useRef<HTMLDivElement>(null);
  const scrollToForm = () => {
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };
  const empty = {
    title: '',
    badgeLabel: '',
    scope: 'category' as QtyDiscountRule['scope'],
    targetIds: [] as string[],
    basis: 'qty' as 'qty' | 'amount',
    discountType: 'percent' as QtyDiscountType,
    minQty: 20,
    unitLabel: 'kg',
    percent: 3,
    discountValue: 1,
    bonusProductId: '',
    description: '',
    salesDocId: '',
    startDate: '',
    endDate: '',
    active: true,
  };
  const [form, setForm] = useState(empty);

  useEffect(() => {
    fetchQtyDiscounts().then(setRules).catch(() => setRules([]));
    fetchCategories().then(setCategories).catch(() => setCategories([]));
    fetchProducts().then(setProducts).catch(() => setProducts([]));
    fetchSalesDocConfig().then(setSdConfig).catch(() => setSdConfig(null));
  }, []);

  const brands = Array.from<string>(new Set(products.map((p) => String(p.brand || '').trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  );
  const options: { id: string; label: string }[] =
    form.scope === 'category'
      ? categories.map((c) => ({ id: c.id, label: c.nameUz }))
      : form.scope === 'brand'
      ? brands.map((b) => ({ id: b, label: b }))
      : form.scope === 'product'
      ? products.map((p) => ({ id: p.id, label: `${p.nameUz}${p.unit ? ' · ' + p.unit : ''}` }))
      : [];
  const shown = options
    .filter((o) => !filter.trim() || o.label.toLowerCase().includes(filter.trim().toLowerCase()))
    .slice(0, 300);
  const labelOf = (r: QtyDiscountRule, id: string) =>
    r.scope === 'category'
      ? categories.find((c) => c.id === id)?.nameUz || id
      : r.scope === 'product'
      ? products.find((p) => p.id === id)?.nameUz || id
      : id;

  const handleSyncFromSalesDoc = async () => {
    setSyncingSd(true);
    setMsg(null);
    try {
      const res = await syncSalesDocDiscounts();
      if (res.config) setSdConfig(res.config);
      if (Array.isArray(res.rules)) setRules(res.rules);
      if (res.success) {
        setMsg(res.note || "SalesDoctor chegirma va bonuslari yangilandi.");
      } else {
        setMsg('Xatolik: ' + (res.error || "SalesDoctor'dan yuklab bo'lmadi."));
      }
    } catch (e: any) {
      setMsg('Xatolik: ' + (e?.message || "SalesDoctor'dan yuklab bo'lmadi."));
    } finally {
      setSyncingSd(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const payload: Partial<QtyDiscountRule> = {
        title: form.title,
        badgeLabel: form.badgeLabel || undefined,
        scope: form.scope,
        targetIds: form.scope === 'all' ? [] : form.targetIds,
        basis: form.basis,
        discountType: form.discountType,
        minQty: Number(form.minQty),
        unitLabel: form.unitLabel,
        percent: Number(form.percent),
        discountValue: Number(form.discountValue),
        bonusProductId: form.discountType === 'bonus' && form.bonusProductId ? form.bonusProductId : undefined,
        description: form.description || undefined,
        salesDocId: form.salesDocId || undefined,
        startDate: form.startDate || '',
        endDate: form.endDate || '',
        active: form.active,
      };
      if (editId) {
        const u = await updateQtyDiscount(editId, payload);
        setRules((prev) => prev.map((x) => (x.id === u.id ? u : x)));
        setMsg(`"${u.title}" yangilandi.`);
      } else {
        const c = await createQtyDiscount(payload);
        setRules((prev) => {
          const cleaned = c.salesDocId
            ? prev.filter((x) => !(x.source === 'salesdoc' && x.salesDocId === c.salesDocId))
            : prev;
          return [c, ...cleaned];
        });
        setMsg(`"${c.title}" qo'shildi va bazaga saqlandi.`);
      }
      setForm(empty);
      setEditId(null);
      setFilter('');
      fetchSalesDocConfig().then(setSdConfig).catch(() => {});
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
    try {
      await deleteQtyDiscount(r.id);
      setRules((prev) => prev.filter((x) => x.id !== r.id));
      setMsg(`"${r.title}" o'chirildi.`);
    } catch (e: any) {
      setMsg('Xatolik: ' + (e?.message || ''));
    }
  };

  const startEdit = (r: QtyDiscountRule) => {
    const dt = getQtyRuleType(r);
    const isSdBonus = dt === 'info' && Boolean(r.salesDocId?.startsWith('bonus:'));
    setEditId(r.id);
    setForm({
      title: r.title,
      badgeLabel: r.badgeLabel || '',
      scope: r.scope,
      targetIds: r.targetIds || [],
      basis: r.basis === 'amount' ? 'amount' : 'qty',
      discountType: dt === 'info' ? (isSdBonus ? 'bonus' : 'percent') : dt,
      minQty: r.minQty > 0 ? r.minQty : 10,
      unitLabel: r.unitLabel || 'dona',
      percent: r.percent > 0 ? r.percent : 3,
      discountValue:
        r.discountValue && r.discountValue > 0 ? r.discountValue : dt === 'fixed' ? 50000 : 1,
      bonusProductId: r.bonusProductId || '',
      description: r.description || '',
      salesDocId: r.salesDocId || '',
      startDate: r.startDate || '',
      endDate: r.endDate || '',
      active: r.active,
    });
    scrollToForm();
  };

  const unlinkedSdBonuses = (sdConfig?.bonuses || []).filter((b) => b.active && !b.linkedRuleId);
  const inp =
    'w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-rose-500';

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Gift className="w-5 h-5 text-rose-600" />
            <span>Aksiya va chegirmalar (SalesDoctor + qo&apos;lda)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Botning tepa qismida ko&apos;rinadigan skidka va aksiyalar. SalesDoctor&apos;dan bonuslar sinxronlanadi, shuningdek aniq
            miqdor/summa chegirmalarini qo&apos;lda qo&apos;shishingiz mumkin. Buyurtmada chegirma server tomonidan qayta hisoblanadi.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSyncFromSalesDoc}
          disabled={syncingSd}
          className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingSd ? 'animate-spin' : ''}`} />
          <span>{syncingSd ? 'Yuklanmoqda...' : "SalesDoctor'dan yangilash"}</span>
        </button>
      </div>

      {sdConfig?.lastDiscountSyncNote && (
        <div className="bg-sky-50 border border-sky-200 text-sky-900 rounded-xl px-3 py-2 text-[11px] font-semibold leading-snug">
          {sdConfig.lastDiscountSyncNote}
        </div>
      )}

      <div className="bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2.5 text-[11px] leading-snug flex items-start gap-2">
        <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-900">Eslatma:</strong> Standart SalesDoctor API v2 faqat bonus nomlarini (<code className="font-mono text-[10px]">getBonus</code>) yuboradi — foizli <strong className="text-slate-900">skitka</strong> va bonus sonlarini bermaydi. Foiz/summa chegirmalarini quyidan bir marta kiriting (doimiy saqlanadi), kelgan bonuslarda esa <strong className="text-slate-900">«Shartini sozlash»</strong> tugmasini bosing yoki SalesDoctor&apos;da bonus nomiga <span className="font-mono">10+1</span> / <span className="font-mono">20 kg -3%</span> deb yozing.
        </div>
      </div>

      {unlinkedSdBonuses.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-2">
          <div className="text-[11px] font-extrabold text-amber-900">
            SalesDoctor&apos;dan kelgan faol bonuslar ({unlinkedSdBonuses.length} ta) — aniq shartini biriktiring:
          </div>
          <div className="flex flex-wrap gap-2">
            {unlinkedSdBonuses.map((b) => (
              <div
                key={b.sdId}
                className="bg-white border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-xs"
              >
                <span className="font-bold text-slate-800">{b.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    const existingAuto = rules.find((r) => r.salesDocId === b.sdId);
                    if (existingAuto) {
                      startEdit(existingAuto);
                    } else {
                      setEditId(null);
                      setForm({
                        ...empty,
                        title: b.name.slice(0, 80),
                        salesDocId: b.sdId,
                        discountType: 'bonus',
                        minQty: 10,
                        discountValue: 1,
                        unitLabel: 'dona',
                        scope: 'product',
                      });
                      scrollToForm();
                    }
                  }}
                  className="text-[11px] font-extrabold text-rose-600 hover:underline cursor-pointer"
                >
                  Shartini sozlash →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        ref={formRef}
        className={`grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 border rounded-xl p-3 transition-shadow ${
          editId ? 'border-rose-300 ring-2 ring-rose-500/25' : 'border-slate-200'
        }`}
      >
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block text-[11px] font-bold text-slate-600">
              Nomi (mijozga ko&apos;rinadi)
              <input
                className={inp}
                value={form.title}
                maxLength={80}
                placeholder="Semichka 20 kg dan"
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label className="block text-[11px] font-bold text-slate-600">
              Kartochka tegi
              <input
                className={inp}
                value={form.badgeLabel}
                maxLength={20}
                placeholder="SEMICHKA"
                onChange={(e) => setForm({ ...form, badgeLabel: e.target.value.toUpperCase() })}
              />
            </label>
          </div>

          <div className="flex gap-1.5">
            {(
              [
                { id: 'percent', label: 'Foiz (%)' },
                { id: 'fixed', label: "Summa (so'm)" },
                { id: 'bonus', label: "Bonus (sovg'a)" },
              ] as const
            ).map((dt) => (
              <button
                key={dt.id}
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    discountType: dt.id,
                    discountValue: dt.id === 'fixed' ? 50000 : dt.id === 'bonus' ? 1 : form.discountValue,
                  })
                }
                className={`flex-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  form.discountType === dt.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {dt.label}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5">
            {(['qty', 'amount'] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() =>
                  setForm({ ...form, basis: b, minQty: b === 'amount' ? 400000 : 20, unitLabel: b === 'amount' ? "so'm" : 'kg' })
                }
                className={`flex-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  form.basis === b ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {b === 'qty' ? 'Miqdor bo‘yicha (kg, korobka)' : 'Summa bo‘yicha (so‘m)'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className={`block text-[11px] font-bold text-slate-600 ${form.basis === 'amount' ? 'col-span-2' : ''}`}>
              {form.basis === 'amount' ? "Min. summa (so'm)" : 'Min. miqdor'}
              <input
                type="number"
                min={0}
                step="any"
                className={inp}
                value={form.minQty}
                onChange={(e) => setForm({ ...form, minQty: e.target.value as any })}
              />
            </label>
            <label className={`block text-[11px] font-bold text-slate-600 ${form.basis === 'amount' ? 'hidden' : ''}`}>
              Birlik
              <select
                className={inp}
                value={form.unitLabel}
                onChange={(e) => setForm({ ...form, unitLabel: e.target.value })}
              >
                <option value="kg">kg</option>
                <option value="korobka">korobka</option>
                <option value="dona">dona</option>
                <option value="qop">qop</option>
                <option value="blok">blok</option>
                <option value="quti">quti</option>
                <option value="pachka">pachka</option>
              </select>
            </label>
            {form.discountType === 'percent' ? (
              <label className="block text-[11px] font-bold text-slate-600">
                Chegirma %
                <input
                  type="number"
                  min={0}
                  max={90}
                  step="any"
                  className={inp}
                  value={form.percent}
                  onChange={(e) => setForm({ ...form, percent: e.target.value as any })}
                />
              </label>
            ) : (
              <label className="block text-[11px] font-bold text-slate-600">
                {form.discountType === 'fixed' ? "Chegirma (so'm)" : 'Bonus soni'}
                <input
                  type="number"
                  min={0}
                  step="any"
                  className={inp}
                  value={form.discountValue}
                  onChange={(e) => setForm({ ...form, discountValue: e.target.value as any })}
                />
              </label>
            )}
          </div>

          {form.discountType === 'bonus' && (
            <label className="block text-[11px] font-bold text-slate-600">
              Bonus mahsuloti (ixtiyoriy — bo&apos;sh qolsa o&apos;sha mahsulotdan)
              <select
                className={inp}
                value={form.bonusProductId}
                onChange={(e) => setForm({ ...form, bonusProductId: e.target.value })}
              >
                <option value="">O&apos;sha mahsulotdan</option>
                {products.slice(0, 400).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameUz}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] font-bold text-slate-600">
              Boshlanishi (ixtiyoriy)
              <input
                type="date"
                className={inp}
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </label>
            <label className="block text-[11px] font-bold text-slate-600">
              Tugashi (ixtiyoriy)
              <input
                type="date"
                className={inp}
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              />
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <div className="grid grid-cols-4 gap-1">
            {(['category', 'brand', 'product', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setForm({ ...form, scope: s, targetIds: [] });
                  setFilter('');
                }}
                className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  form.scope === s ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {s === 'category' ? 'Kategoriya' : s === 'brand' ? 'Brend' : s === 'product' ? 'Mahsulot' : 'Barchasi'}
              </button>
            ))}
          </div>
          {form.scope === 'all' ? (
            <div className="h-44 bg-white border border-dashed border-slate-300 rounded-lg p-4 flex items-center justify-center text-center text-xs font-semibold text-slate-600">
              Ushbu chegirma katalogdagi barcha mahsulotlarga amal qiladi.
            </div>
          ) : (
            <>
              <input className={inp} placeholder="Qidirish…" value={filter} onChange={(e) => setFilter(e.target.value)} />
              <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-lg p-1.5 space-y-0.5">
                {shown.length === 0 && <div className="text-[11px] text-slate-400 p-1">Ro&apos;yxat bo&apos;sh</div>}
                {shown.map((o) => (
                  <label
                    key={o.id}
                    className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 px-1 py-0.5 rounded hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      className="accent-rose-600"
                      checked={form.targetIds.includes(o.id)}
                      onChange={() =>
                        setForm({
                          ...form,
                          targetIds: form.targetIds.includes(o.id)
                            ? form.targetIds.filter((x) => x !== o.id)
                            : [...form.targetIds, o.id],
                        })
                      }
                    />
                    <span className="truncate">{o.label}</span>
                  </label>
                ))}
              </div>
              <div className="text-[11px] text-slate-500">Tanlangan: {form.targetIds.length} ta</div>
            </>
          )}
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
        <div className="text-xs text-slate-400">Hozircha chegirma yo&apos;q.</div>
      ) : (
        <div className="space-y-2">
          {rules.map((r) => {
            const isInfo = getQtyRuleType(r) === 'info';
            return (
              <div
                key={r.id}
                className={`border rounded-xl p-3 flex flex-wrap items-center gap-3 ${
                  r.active ? 'border-slate-200' : 'border-slate-200 opacity-60'
                }`}
              >
                <span className="text-base font-black text-rose-600 min-w-[68px] tabular-nums">
                  {formatQtyRuleHeadline(r)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-extrabold text-slate-900">{r.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        r.source === 'salesdoc' || r.salesDocId
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {r.source === 'salesdoc' ? 'SalesDoctor' : r.salesDocId ? 'SalesDoctor · sozlangan' : "Qo'lda"}
                    </span>
                    {r.badgeLabel && (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 uppercase">
                        {r.badgeLabel}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {isInfo
                      ? "Faqat e'lon — hisoblanishi uchun «Shartini sozlash» tugmasini bosing"
                      : `${formatQtyThreshold(r)} dan`}
                    {' · '}
                    {r.scope === 'all'
                      ? 'Barcha mahsulotlar'
                      : `${r.scope === 'category' ? 'Kategoriya' : r.scope === 'brand' ? 'Brend' : 'Mahsulot'}: ${r.targetIds
                          .map((id) => labelOf(r, id))
                          .join(', ')}`}
                    {r.startDate || r.endDate ? ` · ${r.startDate || '…'} — ${r.endDate || '…'}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggle(r)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    r.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {r.active ? 'Faol' : "O'chiq"}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(r)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-300 cursor-pointer"
                >
                  {isInfo ? 'Shartini sozlash' : 'Tahrirlash'}
                </button>
                <button
                  type="button"
                  onClick={() => remove(r)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-rose-300 text-rose-700 cursor-pointer"
                >
                  O&apos;chirish
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
