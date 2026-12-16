import React, { useState, useEffect } from 'react';
import { Sliders, MapPin, ShoppingCart, DollarSign, ShieldAlert, CheckCircle2, Save, Info, Trash2, Download, FileSpreadsheet, RefreshCw, Building2, PhoneCall } from 'lucide-react';
import { SystemSettings, AiConfigStatus } from '../../types';
import {
  fetchSettings,
  updateSettings,
  resetDatabaseExceptProducts,
  fetchAiConfig,
  saveAiConfig,
  deleteAiConfig,
  testAiConfig,
} from '../../services/api';
import { IMPORT_TEMPLATES, downloadTemplateById } from '../../utils/templateUtils';
import { ClientQrPoster } from './ClientQrPoster';

/**
 * AI kaliti kartasi. Admin istalgan provayder kalitini qo'yadi (Gemini, OpenAI, Claude, Groq,
 * OpenRouter, DeepSeek, xAI, Mistral) — server kalitni tekshirib, provayder va modelni o'zi aniqlaydi.
 * Kalit faqat serverda saqlanadi; bu yerga faqat oxirgi 4 belgisi qaytadi.
 */
const AiKeyCard: React.FC = () => {
  const [status, setStatus] = useState<AiConfigStatus | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | 'delete' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetchAiConfig()
      .then(setStatus)
      .catch((err) => setNotice({ ok: false, text: err?.message || "AI holatini o'qib bo'lmadi" }));
  }, []);

  const handleSave = async () => {
    if (!apiKey.trim() && !model.trim()) {
      setNotice({ ok: false, text: 'AI API kalitini kiriting.' });
      return;
    }
    setBusy('save');
    setNotice(null);
    try {
      const st = await saveAiConfig({ apiKey: apiKey.trim() || undefined, model: model.trim() || undefined });
      setStatus(st);
      setApiKey('');
      setNotice({ ok: true, text: `Ulandi: ${st.providerLabel} · model ${st.model}` });
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'Kalitni tekshirib bo\'lmadi' });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    setBusy('test');
    setNotice(null);
    try {
      const res = await testAiConfig();
      if (res.status) setStatus(res.status);
      else fetchAiConfig().then(setStatus).catch(() => {});
      setNotice(res.ok ? { ok: true, text: `AI javob berdi: «${res.reply || 'OK'}»` } : { ok: false, text: res.error || 'AI javob bermadi' });
    } catch (err: any) {
      fetchAiConfig().then(setStatus).catch(() => {});
      setNotice({ ok: false, text: err?.message || 'AI javob bermadi' });
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    setBusy('delete');
    setNotice(null);
    try {
      setStatus(await deleteAiConfig());
      setNotice({ ok: true, text: "Admin kaliti o'chirildi." });
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || "O'chirib bo'lmadi" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-black text-slate-900 text-sm">AI kaliti (mijozlar uchun AI Maslahatchi)</h3>
          <p className="text-xs text-slate-500 mt-1">
            Istalgan AI xizmati kalitini qo&apos;ying: Gemini, OpenAI, Claude, Groq, OpenRouter, DeepSeek, xAI yoki Mistral.
            Tizim kalitni tekshirib, xizmat turini va modelni o&apos;zi aniqlaydi.
          </p>
        </div>
        <span
          className={`shrink-0 text-[11px] font-black px-2.5 py-1 rounded-full ${
            status?.configured && !status?.lastError
              ? 'bg-emerald-100 text-emerald-700'
              : status?.lastError
              ? 'bg-amber-100 text-amber-800'
              : 'bg-rose-100 text-rose-700'
          }`}
        >
          {status?.configured && !status?.lastError ? 'Ulangan' : status?.lastError ? 'Kalitda xatolik' : 'Ulanmagan'}
        </span>
      </div>

      {status?.configured && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs text-slate-700 space-y-1">
          <div><b>Xizmat:</b> {status.providerLabel}</div>
          <div><b>Model:</b> {status.model}</div>
          {status.keyHint && <div><b>Kalit:</b> {status.keyHint}</div>}
          {status.source === 'env' && <div className="text-slate-500">Server muhitidagi GEMINI_API_KEY ishlatilmoqda.</div>}
          {status.lastError && <div className="text-rose-600"><b>Oxirgi xato:</b> {status.lastError}</div>}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
        <label className="text-xs font-bold text-slate-700 space-y-1.5">
          <span>API kalit</span>
          <input
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={status?.keyHint ? `Yangi kalit (hozirgi: ${status.keyHint})` : 'AIza… / sk-… / sk-ant-… / gsk_…'}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 font-mono text-xs focus:outline-none focus:border-indigo-500"
          />
        </label>
        <label className="text-xs font-bold text-slate-700 space-y-1.5">
          <span>Model (ixtiyoriy)</span>
          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="avtomatik"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 font-mono text-xs focus:outline-none focus:border-indigo-500"
          />
        </label>
      </div>

      {notice && (
        <div className={`text-xs font-semibold rounded-xl px-3 py-2 ${notice.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
          {notice.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={handleSave} disabled={busy !== null}
          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs">
          {busy === 'save' ? 'Tekshirilmoqda…' : 'Tekshirish va saqlash'}
        </button>
        <button type="button" onClick={handleTest} disabled={busy !== null || !status?.configured}
          className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs">
          {busy === 'test' ? 'Sinanmoqda…' : 'AI ni sinash'}
        </button>
        {status?.source === 'admin' && (
          <button type="button" onClick={handleDelete} disabled={busy !== null}
            className="bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold px-4 py-2.5 rounded-xl text-xs">
            Kalitni o&apos;chirish
          </button>
        )}
      </div>
    </div>
  );
};

export const SystemSettingsModule: React.FC = () => {
  const [settings, setSettings] = useState<SystemSettings>({
    minOrderAmountClient: 50000,
    minOrderAmountAgent: 200000,
    isGeolocationRequiredForClient: true,
  });
  const [loading, setLoading] = useState(true);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  
  // Database Reset States
  const [isResetting, setIsResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setLoading(true);
      const data = await fetchSettings();
      setSettings(data);
    } catch (err) {
      console.error('Error fetching settings:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorNotice(null);
    try {
      const updated = await updateSettings(settings);
      setSettings(updated);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: any) {
      console.error('Error saving settings:', err);
      setErrorNotice(err?.message || "Sozlamalarni saqlashda xatolik yuz berdi");
    }
  };

  const handleExecuteDatabaseReset = async () => {
    setErrorNotice(null);
    try {
      setIsResetting(true);
      const result = await resetDatabaseExceptProducts();
      setShowResetConfirmModal(false);
      setResetMessage(result.message || "Mahsulotlardan tashqari barcha ma'lumotlar tozalandi!");
      setTimeout(() => setResetMessage(null), 5000);
    } catch (err: any) {
      console.error("Reset error:", err);
      setShowResetConfirmModal(false);
      setErrorNotice(err?.message || "Ma'lumotlar omborini tozalashda xatolik yuz berdi");
    } finally {
      setIsResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 font-bold animate-pulse text-xs">
        Sozlamalar yuklanmoqda...
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs font-sans p-1 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-slate-900">
              Tizim Sozlamalari (Limitlar va Geolokatsiya)
            </h2>
            <p className="text-[11px] text-slate-500">
              Klientlar va Agentlar uchun minimal zakaz miqdorlarini va geolokatsiya majburiyligini boshqarish.
            </p>
          </div>
        </div>

        {savedSuccess && (
          <div className="bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 animate-bounce">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Muvaffaqiyatli saqlandi!</span>
          </div>
        )}
      </div>

      {errorNotice && (
        <div className="bg-rose-50 border border-rose-300 text-rose-800 px-4 py-3 rounded-2xl text-xs font-bold">
          {errorNotice}
        </div>
      )}

      {/* Client Web App & Bot QR Code Poster */}
      <ClientQrPoster theme="light" />

      <form onSubmit={handleSave} className="space-y-4">
        {/* Section 0: Company Info & Contact Phone for Telegram Mini App */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 border-b border-slate-100 pb-2">
            <Building2 className="w-4 h-4 text-red-600" />
            <span>Korxona Haqida Ma&apos;lumot va Aloqa Raqami (Mini App Banneri)</span>
          </div>

          <p className="text-[11px] text-slate-500">
            Ushbu ma&apos;lumotlar mijozlar Telegram Mini App katalogiga kirganida yuqori qismdagi korxona blokida ko&apos;rsatiladi.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-slate-800 font-extrabold text-xs">
                Korxona Nomi (Sarlavha):
              </label>
              <input
                type="text"
                value={settings.companyName || ''}
                onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                placeholder="Namdistribution group"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-slate-900 font-bold text-xs focus:outline-none focus:border-red-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-slate-800 font-extrabold text-xs flex items-center gap-1.5">
                <PhoneCall className="w-3.5 h-3.5 text-red-600" />
                <span>Bog&apos;lanish Uchun Telefon Raqami:</span>
              </label>
              <input
                type="text"
                value={settings.contactPhone || ''}
                onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                placeholder="+998 90 123 45 67"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-slate-900 font-mono font-bold text-xs focus:outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-slate-800 font-extrabold text-xs">
              Korxona Haqida Qisqacha Ma&apos;lumot:
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={settings.companyInfoText || ''}
              onChange={(e) => setSettings({ ...settings, companyInfoText: e.target.value })}
              placeholder="Korxonangiz faoliyati, yetkazib berish hududlari va afzalliklari haqida qisqacha ma'lumot..."
              className="w-full bg-slate-50 border border-slate-300 rounded-2xl p-3 text-slate-900 text-xs focus:outline-none focus:border-red-600 font-sans"
            />
          </div>
        </div>

        {/* Section 1: Minimal Order Amounts */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 border-b border-slate-100 pb-2">
            <ShoppingCart className="w-4 h-4 text-indigo-600" />
            <span>Minimal Zakaz Miqdori (Summasi) Limiti</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Client Limit */}
            <div className="bg-indigo-50/60 border border-indigo-200 p-4 rounded-2xl space-y-2">
              <label className="block text-indigo-950 font-extrabold text-xs">
                🛍️ Klientlar (Xaridorlar) uchun Minimal Zakaz Summasi (UZS):
              </label>
              <p className="text-[11px] text-slate-600">
                Mijoz ilovadan buyurtma berayotganda savatcha summasi ushbu miqdordan kam bo'lsa, xaridni tasdiqlay olmaydi.
              </p>
              <div className="relative">
                <input
                  type="number"
                  required
                  min={0}
                  step={5000}
                  value={settings.minOrderAmountClient}
                  onChange={(e) =>
                    setSettings({ ...settings, minOrderAmountClient: Number(e.target.value) })
                  }
                  className="w-full bg-white border border-indigo-300 rounded-xl p-3 text-slate-900 font-mono font-extrabold text-sm focus:outline-none focus:border-indigo-600"
                />
                <span className="absolute right-3 top-3 text-xs font-bold text-slate-400">UZS</span>
              </div>
            </div>

            {/* Agent Limit */}
            <div className="bg-amber-50/60 border border-amber-200 p-4 rounded-2xl space-y-2">
              <label className="block text-amber-950 font-extrabold text-xs">
                💼 Agentlar (Savdo Vakillari) uchun Minimal Zakaz Summasi (UZS):
              </label>
              <p className="text-[11px] text-slate-600">
                Savdo agenti B2B mijoz do'koniga borib zakaz olayotganda ushbu minimal limitdan kam summa kirita olmaydi.
              </p>
              <div className="relative">
                <input
                  type="number"
                  required
                  min={0}
                  step={10000}
                  value={settings.minOrderAmountAgent}
                  onChange={(e) =>
                    setSettings({ ...settings, minOrderAmountAgent: Number(e.target.value) })
                  }
                  className="w-full bg-white border border-amber-300 rounded-xl p-3 text-slate-900 font-mono font-extrabold text-sm focus:outline-none focus:border-amber-600"
                />
                <span className="absolute right-3 top-3 text-xs font-bold text-slate-400">UZS</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Geolocation Requirement */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 border-b border-slate-100 pb-2">
            <MapPin className="w-4 h-4 text-emerald-600" />
            <span>Mijoz Buyurtmasida Geolokatsiya (GPS) Majburiyligi</span>
          </div>

          <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="font-extrabold text-slate-900 text-xs">
                Buyurtma rasmiylashtirishda GPS joylashuvni aniqlashni majburiy qilish
              </h4>
              <p className="text-[11px] text-slate-500 max-w-lg">
                Agar bu funksiya **yoqilgan** bo'lsa, mijoz buyurtma berishdan oldin 'Mening joylashuvimni aniqlash' tugmasini bosib, GPS koordinatalarini yuborishi shart bo'ladi. Kuryer aniq yetkazib bera oladi.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className={`text-xs font-black ${settings.isGeolocationRequiredForClient ? 'text-emerald-700' : 'text-slate-400'}`}>
                {settings.isGeolocationRequiredForClient ? '🔴 MAJBURII' : '⚪ IXTIYORIY'}
              </span>

              <button
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    isGeolocationRequiredForClient: !settings.isGeolocationRequiredForClient,
                  })
                }
                className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  settings.isGeolocationRequiredForClient ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    settings.isGeolocationRequiredForClient ? 'translate-x-7' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Section 3: Checkout Notice & Terms */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
              <Info className="w-4 h-4 text-amber-500" />
              <span>Mijoz Buyurtma Eslatmasi va Shartlari</span>
            </div>

            <div className="flex items-center gap-2">
              <span className={`text-xs font-bold ${settings.checkoutNoticeEnabled !== false ? 'text-amber-600' : 'text-slate-400'}`}>
                {settings.checkoutNoticeEnabled !== false ? 'YOQILGAN' : 'O\'CHIRILGAN'}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    checkoutNoticeEnabled: settings.checkoutNoticeEnabled === false ? true : false,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  settings.checkoutNoticeEnabled !== false ? 'bg-amber-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    settings.checkoutNoticeEnabled !== false ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Mijoz buyurtma rasmiylashtirish jarayonida ushbu eslatma va ixtiyoriy shartlarni o'qiydi hamda "Roziman" katagini belgilashi shart bo'ladi.
          </p>

          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700 text-xs">
              Eslatma va Shartlar Matni (Admin xohlagancha o'zgartirishi mumkin):
            </label>
            <textarea
              rows={4}
              value={settings.checkoutNoticeText || ''}
              onChange={(e) => setSettings({ ...settings, checkoutNoticeText: e.target.value })}
              placeholder="Eslatmani kiriting..."
              className="w-full bg-slate-50 border border-slate-300 rounded-2xl p-3 text-slate-900 text-xs focus:outline-none focus:border-amber-500 font-sans"
            />
          </div>
        </div>

        {/* Section 4: Download Import Templates Center */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
              <FileSpreadsheet className="w-4.5 h-4.5 text-teal-600" />
              <span>Import Shablonlari Markazi (Excel & CSV)</span>
            </div>
            <span className="text-[10px] bg-teal-50 text-teal-700 font-extrabold font-mono px-2.5 py-1 rounded-lg border border-teal-200">
              UTF-8 (BOM) CSV
            </span>
          </div>

          <p className="text-[11px] text-slate-500">
            Katalog va ERP ma'lumotlarini ommaviy yuklash uchun barcha tayyor shablonlarni ushbu tugmalar orqali yuklab olishingiz mumkin:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {IMPORT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => downloadTemplateById(tpl.id)}
                className="bg-slate-50 hover:bg-teal-50 border border-slate-200 hover:border-teal-300 p-3 rounded-2xl flex items-center justify-between text-left transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">{tpl.icon}</span>
                  <div>
                    <div className="font-extrabold text-slate-900 text-xs group-hover:text-teal-700">
                      {tpl.titleUz}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">{tpl.filename}</div>
                  </div>
                </div>
                <Download className="w-4 h-4 text-slate-400 group-hover:text-teal-600 shrink-0 ml-1" />
              </button>
            ))}
          </div>
        </div>

        {/* Section 5: Clear Database Except Products */}
        <div className="bg-rose-50/50 p-5 rounded-3xl border border-rose-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-rose-100 pb-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-rose-950">
              <Trash2 className="w-4.5 h-4.5 text-rose-600" />
              <span>Ma'lumotlar Omborini Tozalash (Mahsulotlardan Tashqari)</span>
            </div>
            <span className="text-[10px] bg-rose-100 text-rose-800 font-black px-2.5 py-0.5 rounded-full">
              ADMIN TIZIMI
            </span>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            Eslatma: Mahsulotlar (Katalog) va kategoriyalarni <b>saqlab qolgan holda</b>, barcha sinov buyurtmalari, B2B mijozlar, to'lovlar, POS tushumlari va tarixiy jurnallarni tozalash:
          </p>

          {resetMessage && (
            <div className="bg-emerald-100 text-emerald-900 border border-emerald-300 font-extrabold p-3 rounded-2xl text-xs flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
              <span>{resetMessage}</span>
            </div>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowResetConfirmModal(true)}
              className="bg-rose-600 hover:bg-rose-700 text-white font-black px-4 py-2.5 rounded-2xl text-xs flex items-center gap-2 shadow-lg shadow-rose-600/20 transition-all cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Mahsulotlardan Tashqari Barcha Ma'lumotlarni Tozalash</span>
            </button>
          </div>
        </div>

        {/* Submit Button */}
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-6 py-3 rounded-2xl text-xs flex items-center gap-2 shadow-lg shadow-indigo-600/25 transition-all"
          >
            <Save className="w-4 h-4" />
            <span>Sozlamalarni Saqlash</span>
          </button>
        </div>
      </form>

      <AiKeyCard />

      {/* MODAL: RESET DATABASE CONFIRMATION */}
      {showResetConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-rose-200 w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-base">
                Ma'lumotlar Ombori Tozalansinmi?
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Ushbu amal bajarilgach, <b>Mahsulotlar va Kategoriyalar saqlanadi</b>, lekin barcha Buyurtmalar, B2B Mijozlar, To'lovlar va POS Cheklar butunlay tozalanadi.
              </p>
            </div>

            <div className="bg-rose-50 p-3 rounded-2xl border border-rose-200 text-[11px] text-rose-900 font-bold">
              ⚠️ Ushbu amal qaytarilmaydi! Tasdiqlaysizmi?
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs"
              >
                Bekor Qilish
              </button>

              <button
                type="button"
                disabled={isResetting}
                onClick={handleExecuteDatabaseReset}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-black py-2.5 rounded-xl text-xs shadow-lg shadow-rose-600/20 flex items-center justify-center gap-1.5"
              >
                {isResetting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Tozalanmoqda...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Ha, Tozalash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

