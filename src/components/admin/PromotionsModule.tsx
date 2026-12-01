import React, { useState, useEffect } from 'react';
import { Tag, Plus, Calendar, Percent, CheckCircle2, AlertCircle } from 'lucide-react';
import { Promotion } from '../../types';
import { fetchPromotions, createPromotion } from '../../services/api';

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
