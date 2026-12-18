import React, { useState, useEffect } from 'react';
import {
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Lock,
  User,
  Globe,
  Building2,
  Tag,
  Warehouse,
  Package,
  Layers,
  Users,
  MapPin,
  Image as ImageIcon,
  Gift,
} from 'lucide-react';
import { SalesDocConfigStatus } from '../../types';
import { fetchSalesDocConfig, connectSalesDoc, syncSalesDoc, syncSalesDocPhotos } from '../../services/api';

const isPurchasePriceType = (pt: { type?: string; name?: string }) => {
  const t = String(pt.type || '').trim().toLowerCase();
  if (t === 'purchase' || t === 'cost' || t === 'buy' || t === 'incoming') return true;
  return /келиш|приход|закуп|себестоим|кирим|таннарх|kelish|prixod|kirim|tannarx|zakup|purchase|cost\s*price|incoming/i.test(
    String(pt.name || '')
  );
};

export const SalesDoctorModule: React.FC = () => {
  const [config, setConfig] = useState<SalesDocConfigStatus | null>(null);
  const [baseUrl, setBaseUrl] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [filialId, setFilialId] = useState('');
  const [priceTypeId, setPriceTypeId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');

  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSyncingPhotos, setIsSyncingPhotos] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const data = await fetchSalesDocConfig();
      setConfig(data);
      if (data.baseUrl) setBaseUrl(data.baseUrl);
      if (data.login) setLogin(data.login);
      if (data.filialId) setFilialId(data.filialId);
      if (data.priceTypeId) setPriceTypeId(data.priceTypeId);
      if (data.warehouseId) setWarehouseId(data.warehouseId);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || "SalesDoctor holatini yuklashda xatolik." });
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsConnecting(true);
    setStatusMessage(null);
    try {
      const res = await connectSalesDoc({
        baseUrl,
        login,
        password: password.trim() || undefined,
        filialId,
        priceTypeId,
        warehouseId,
      });
      setConfig(res.config);
      if (res.config?.filialId) setFilialId(res.config.filialId);
      if (res.config?.priceTypeId) setPriceTypeId(res.config.priceTypeId);
      if (res.config?.warehouseId) setWarehouseId(res.config.warehouseId);
      setPassword('');
      if (res.success) {
        const c = res.config?.syncedCounts;
        const warn = res.syncWarning || res.config?.lastSyncError;
        setStatusMessage({
          type: warn ? 'error' : 'success',
          text: warn
            ? `SalesDoctor ga ulandi, lekin ogohlantirish: ${warn}`
            : `SalesDoctor API v2 ga ulandi va ${c?.products ?? 0} ta mahsulot, ${c?.categories ?? 0} ta kategoriya avtomatik sinxronlandi!`,
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || "Ulanib bo'lmadi." });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || "SalesDoctor bilan ulanishda xatolik." });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSync = async () => {
    setIsSyncing(true);
    setStatusMessage(null);
    try {
      const res = await syncSalesDoc({ filialId, priceTypeId, warehouseId });
      setConfig(res.config);
      if (res.config?.priceTypeId !== undefined) setPriceTypeId(res.config.priceTypeId);
      if (res.success) {
        const c = res.config.syncedCounts;
        const warn = res.syncWarning || res.config?.lastSyncError;
        setStatusMessage({
          type: warn ? 'error' : 'success',
          text: warn
            ? `Sinxronizatsiya ogohlantirish bilan yakunlandi: ${warn}`
            : `Sinxronizatsiya yakunlandi: ${c.products} ta mahsulot, ${c.categories} ta kategoriya, ${c.discounts ?? 0} ta aksiya/bonus, ${c.warehouses} ta ombor, ${c.priceTypes} ta narx turi yuklandi.`,
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || "Sinxronizatsiya xatosi." });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || "Sinxronizatsiya bajarilmadi." });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncPhotos = async () => {
    setIsSyncingPhotos(true);
    setStatusMessage(null);
    try {
      const res = await syncSalesDocPhotos();
      setConfig(res.config);
      if (res.success && res.stats) {
        setStatusMessage({
          type: res.stats.cached > 0 || res.stats.totalWithImages === 0 ? 'success' : 'error',
          text:
            res.stats.totalWithImages === 0
              ? "SalesDoctor katalogida rasmli mahsulot topilmadi."
              : `Rasmlar sinxronlandi: ${res.stats.cached} / ${res.stats.totalWithImages} ta mahsulot rasmi serverga saqlandi (yangi: ${res.stats.newlyDownloaded}).`,
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || "Rasmlarni yuklab bo'lmadi." });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || "Rasmlarni sinxronlashda xatolik." });
    } finally {
      setIsSyncingPhotos(false);
    }
  };

  return (
    <div className="space-y-4 text-xs font-sans max-w-5xl mx-auto p-1">
      {/* Header Banner */}
      <div className="bg-slate-900 text-white p-5 rounded-3xl border border-slate-800 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-white">SalesDoctor API v2 Integratsiyasi</h2>
              <span
                className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                  config?.connected
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}
              >
                {config?.connected ? 'ULANGAN' : 'ULANMAGAN'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Mahsulotlar katalogi, rasmlar, kategoriyalar, narxlar (getPrice), ombor qoldiqlari (getStock) va aksiyalar/bonuslar (getBonus) to‘g‘ridan-to‘g‘ri SalesDoctor bazasidan yuklanadi va serverga saqlanadi.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncPhotos}
            disabled={isSyncingPhotos || isSyncing || !config?.baseUrl}
            className="bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sky-300 border border-slate-700 font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2 transition-all cursor-pointer"
          >
            <ImageIcon className={`w-4 h-4 ${isSyncingPhotos ? 'animate-pulse' : ''}`} />
            <span>{isSyncingPhotos ? 'Rasmlar yuklanmoqda...' : 'Rasmlarni Yuklash'}</span>
          </button>

          <button
            type="button"
            onClick={handleSync}
            disabled={isSyncing || !config?.connected}
            className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-lg transition-all cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Yuklanmoqda...' : 'Katalog, Narx va Qoldiqni Sinxronlash'}</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center gap-2 font-semibold ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {(config?.lastSyncError || config?.lastPhotoSyncError) && !statusMessage && (
        <div className="p-3.5 rounded-2xl border bg-amber-50 border-amber-300 text-amber-900 flex items-center gap-2 font-semibold">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{config.lastSyncError || config.lastPhotoSyncError}</span>
        </div>
      )}

      {(config?.lastDiscountSyncNote || config?.connected) && (
        <div className="p-3 rounded-2xl border bg-sky-50 border-sky-200 text-sky-900 space-y-2 text-[11px]">
          <div className="flex items-start gap-2 font-medium">
            <Gift className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              {config?.lastDiscountSyncNote && <div>{config.lastDiscountSyncNote}</div>}
              {config?.connected && (
                <div className="text-[10.5px] text-sky-700">
                  Avtomatik chegirma tekshiruvi: har {config.autoSyncIntervalMinutes ?? 15} daqiqada (server qayta
                  ishga tushganda ham ulanib turishi uchun server sozlamalarida SalesDoctor login/parolini saqlash mumkin).
                </div>
              )}
            </div>
          </div>
          {config?.discountProbeSummary && config.discountProbeSummary.length > 0 && (
            <details className="bg-white/80 border border-sky-200/80 rounded-xl px-3 py-2 text-[10.5px]">
              <summary className="font-bold text-sky-950 cursor-pointer select-none">
                Tekshirilgan SalesDoctor API metodlari ({config.discountProbeSummary.filter((p) => p.status === 'ok').length}{' '}
                ta ma&apos;lumot qaytardi / {config.discountProbeSummary.length} ta tekshirildi)
              </summary>
              <div className="mt-2 max-h-48 overflow-y-auto divide-y divide-slate-100 font-mono text-[10px]">
                {config.discountProbeSummary.map((p) => (
                  <div key={`${p.endpoint}:${p.method}`} className="py-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">
                      /{p.endpoint} · {p.method}
                    </span>
                    <span
                      className={
                        p.status === 'ok'
                          ? 'text-emerald-700 font-bold'
                          : p.status === 'empty'
                            ? 'text-amber-700'
                            : 'text-slate-400'
                      }
                    >
                      {p.status === 'ok'
                        ? `${p.count} ta yozuv${p.sampleKeys?.length ? ` [${p.sampleKeys.join(', ')}]` : ''}`
                        : p.status === 'empty'
                          ? "bo'sh (0)"
                          : p.error || 'mavjud emas'}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {/* Connection Credentials Form */}
      <form onSubmit={handleConnect} className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <Link2 className="w-4 h-4 text-blue-600" />
            <span>SalesDoctor Hisob Ma‘lumotlari (/api/v2)</span>
          </h3>
          {config?.lastSyncAt && (
            <span className="text-[11px] text-slate-500 font-mono">
              Oxirgi sinxron: {new Date(config.lastSyncAt).toLocaleString('uz-UZ')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <span>SalesDoctor Domen (URL):</span>
            </label>
            <input
              type="url"
              required
              placeholder="https://kompaniya.salesdoc.io"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
              <User className="w-3.5 h-3.5 text-slate-500" />
              <span>API Login:</span>
            </label>
            <input
              type="text"
              required
              placeholder="api_login"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              <span>API Parol {config?.hasPassword ? "(Saqlangan)" : ""}:</span>
            </label>
            <input
              type="password"
              required={!config?.hasPassword}
              placeholder={config?.hasPassword ? "O'zgartirish uchun kiriting" : "Parol kiriting"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {/* Filial / Price Type / Warehouse Selectors */}
        {config?.connected && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Filial (Ixtiyoriy):</span>
              </label>
              <select
                value={filialId}
                onChange={(e) => setFilialId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-semibold text-slate-900"
              >
                <option value="">Barcha / Asosiy (filialsiz)</option>
                {config.filials.map((f) => (
                  <option key={f.filial_id} value={f.filial_id}>
                    {f.name} (ID: {f.filial_id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Tag className="w-3.5 h-3.5 text-emerald-600" />
                <span>Mijoz Narx Turi (PriceType):</span>
              </label>
              <select
                value={priceTypeId}
                onChange={(e) => setPriceTypeId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-semibold text-slate-900"
              >
                <option value="">Avtomatik (Birinchi sotuv narxi)</option>
                {config.availablePriceTypes.map((pt) => {
                  const isPurchase = isPurchasePriceType(pt);
                  return (
                    <option key={pt.SD_id} value={pt.SD_id} disabled={isPurchase}>
                      {pt.name} {isPurchase ? '(kirim/prixod — mijozga chiqmaydi)' : `(${pt.type || 'sale'})`}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Warehouse className="w-3.5 h-3.5 text-amber-600" />
                <span>Asosiy Ombor (Warehouse):</span>
              </label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-semibold text-slate-900"
              >
                <option value="">Avtomatik</option>
                {config.availableWarehouses.map((w) => (
                  <option key={w.SD_id} value={w.SD_id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isConnecting}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow cursor-pointer"
          >
            <Link2 className="w-4 h-4" />
            <span>{isConnecting ? 'Ulanmoqda...' : 'Ulanishni Tekshirish va Saqlash'}</span>
          </button>
        </div>
      </form>

      {/* Synced Statistics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Kategoriyalar', val: config?.syncedCounts.categories ?? 0, icon: Layers, color: 'text-indigo-600 bg-indigo-50' },
          { label: 'Mahsulotlar', val: config?.syncedCounts.products ?? 0, icon: Package, color: 'text-emerald-600 bg-emerald-50' },
          {
            label: 'Saqlangan Rasmlar',
            val: `${config?.cachedPhotosCount ?? 0} / ${config?.totalPhotoProductsCount ?? 0}`,
            icon: ImageIcon,
            color: 'text-blue-600 bg-blue-50',
          },
          { label: 'Omborlar', val: config?.syncedCounts.warehouses ?? 0, icon: Warehouse, color: 'text-amber-600 bg-amber-50' },
          { label: "Do'konlar (Mijoz)", val: config?.syncedCounts.clients ?? 0, icon: Users, color: 'text-sky-600 bg-sky-50' },
          { label: 'Narx Turlari', val: config?.syncedCounts.priceTypes ?? 0, icon: Tag, color: 'text-rose-600 bg-rose-50' },
          { label: 'Hududlar', val: config?.syncedCounts.territories ?? 0, icon: MapPin, color: 'text-purple-600 bg-purple-50' },
          { label: "O'lchov Birliklari", val: config?.syncedCounts.units ?? 0, icon: Database, color: 'text-teal-600 bg-teal-50' },
          { label: 'Brendlar', val: config?.syncedCounts.brands ?? 0, icon: Building2, color: 'text-slate-700 bg-slate-100' },
          { label: 'Aksiya va bonuslar', val: config?.syncedCounts.discounts ?? 0, icon: Gift, color: 'text-rose-600 bg-rose-50' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center gap-3 shadow-xs">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.color}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-medium">{card.label}</div>
                <div className="text-base font-black text-slate-900 font-mono">{card.val}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
