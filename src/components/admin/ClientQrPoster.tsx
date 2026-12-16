import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, Download, Printer, Copy, RefreshCw, ExternalLink, Smartphone, Send } from 'lucide-react';
import { fetchTelegramConfig, regenerateClientQr } from '../../services/api';
import { printElementById } from '../../utils/printUtils';

interface ClientQrPosterProps {
  theme?: 'dark' | 'light';
}

export const ClientQrPoster: React.FC<ClientQrPosterProps> = ({ theme = 'light' }) => {
  const [clientQrUrl, setClientQrUrl] = useState<string>('');
  const [telegramBotQrUrl, setTelegramBotQrUrl] = useState<string>('');
  const [botUsername, setBotUsername] = useState<string>('');
  const [webQrDataUrl, setWebQrDataUrl] = useState<string>('');
  const [botQrDataUrl, setBotQrDataUrl] = useState<string>('');
  const [qrMode, setQrMode] = useState<'webapp' | 'telegram'>('webapp');
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadConfig = async () => {
    try {
      const cfg = await fetchTelegramConfig();
      const fallbackUrl =
        cfg.clientQrUrl ||
        (cfg.clientQrToken && typeof window !== 'undefined'
          ? `${window.location.origin}/?qr=${cfg.clientQrToken}`
          : '');
      setClientQrUrl(fallbackUrl);
      setTelegramBotQrUrl(cfg.telegramBotQrUrl || '');
      setBotUsername(cfg.botInfo?.username || '');
    } catch {
      // ignore if not loaded yet
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  useEffect(() => {
    if (clientQrUrl) {
      QRCode.toDataURL(clientQrUrl, {
        width: 520,
        margin: 2,
        color: { dark: '#111318', light: '#FFFFFF' },
      })
        .then(setWebQrDataUrl)
        .catch(() => {});
    }
  }, [clientQrUrl]);

  useEffect(() => {
    if (telegramBotQrUrl) {
      QRCode.toDataURL(telegramBotQrUrl, {
        width: 520,
        margin: 2,
        color: { dark: '#111318', light: '#FFFFFF' },
      })
        .then(setBotQrDataUrl)
        .catch(() => {});
    }
  }, [telegramBotQrUrl]);

  const activeUrl = qrMode === 'telegram' && telegramBotQrUrl ? telegramBotQrUrl : clientQrUrl;
  const activeQrImg = qrMode === 'telegram' && botQrDataUrl ? botQrDataUrl : webQrDataUrl;

  const handleDownloadPng = () => {
    if (!activeQrImg) return;
    const link = document.createElement('a');
    link.href = activeQrImg;
    link.download = qrMode === 'telegram' ? 'ndgroup_telegram_bot_qr.png' : 'ndgroup_mijoz_webapp_qr.png';
    link.click();
    setNotice('QR kod PNG rasm sifatida yuklab olindi.');
    setTimeout(() => setNotice(null), 3000);
  };

  const handleCopyLink = () => {
    if (!activeUrl) return;
    navigator.clipboard?.writeText(activeUrl).catch(() => {});
    setNotice(`Havola nusxalandi: ${activeUrl}`);
    setTimeout(() => setNotice(null), 3000);
  };

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    try {
      const cfg = await regenerateClientQr();
      setClientQrUrl(cfg.clientQrUrl || '');
      setNotice("Yangi maxsus QR kod yaratildi! Eski QR kodlar o'chirildi.");
      setTimeout(() => setNotice(null), 4000);
    } catch (err: any) {
      setNotice(`Xatolik: ${err?.message || 'QR kodni yangilab bo‘lmadi'}`);
    } finally {
      setIsRegenerating(false);
    }
  };

  const isDark = theme === 'dark';

  return (
    <div
      className={`rounded-3xl border p-5 space-y-4 ${
        isDark
          ? 'bg-slate-900 border-slate-800 text-slate-100'
          : 'bg-white border-slate-200 text-slate-900 shadow-sm'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 border-slate-700/30">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-red-600/15 text-red-500 border border-red-500/30 flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h3 className={`font-extrabold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Mijoz Paneli Maxsus QR Kodi (Web App & Bot)
            </h3>
            <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Mijoz ushbu QR kodni telefon kamerasi bilan skanerlaganda to&apos;g&apos;ridan-to&apos;g&apos;ri Mijoz Paneli Web App ochiladi.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-950/10 p-1 rounded-xl border border-slate-500/20">
          <button
            type="button"
            onClick={() => setQrMode('webapp')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              qrMode === 'webapp'
                ? 'bg-red-600 text-white'
                : isDark
                ? 'text-slate-300 hover:bg-slate-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Web App QR (Brauzer)</span>
          </button>
          <button
            type="button"
            disabled={!telegramBotQrUrl}
            onClick={() => setQrMode('telegram')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
              qrMode === 'telegram'
                ? 'bg-sky-600 text-white'
                : isDark
                ? 'text-slate-300 hover:bg-slate-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Telegram Bot QR</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        {/* Printable QR Card Preview */}
        <div className="md:col-span-5 flex justify-center">
          <div
            id="ndgroup-client-qr-poster"
            className="bg-white text-slate-950 border-2 border-slate-900 rounded-2xl p-4 w-full max-w-[260px] text-center space-y-2.5 shadow-md"
          >
            <div className="flex items-center justify-center gap-2">
              <img
                src="/brand/nd-logo.webp"
                alt="NDGROUP"
                className="w-7 h-7 rounded-full object-cover border border-red-600"
              />
              <span className="font-black text-xs tracking-tight uppercase">Namdistribution group</span>
            </div>
            <div className="text-[11px] font-bold italic text-red-600">Doim yangi. Doim ND Group.</div>

            <div className="bg-white p-2 rounded-xl border border-slate-200 inline-block">
              {activeQrImg ? (
                <img src={activeQrImg} alt="Mijoz Paneli QR Kodi" className="w-44 h-44 mx-auto" />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                  QR yaratilmoqda...
                </div>
              )}
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] font-black text-red-600 uppercase">
                {qrMode === 'telegram' ? 'Telegram Bot Orqali Kirish' : 'Mijoz Panelini Ochish'}
              </div>
              <div className="text-[10px] text-slate-600 font-medium">
                Kamerani qarating — katalog va buyurtma darhol ochiladi
              </div>
              {botUsername && (
                <div className="text-[10px] font-mono font-bold text-slate-800">@{botUsername}</div>
              )}
            </div>
          </div>
        </div>

        {/* Controls & URL */}
        <div className="md:col-span-7 space-y-3">
          <div
            className={`p-3 rounded-2xl border space-y-1.5 ${
              isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="text-[11px] font-bold opacity-75">
              {qrMode === 'telegram'
                ? 'Telegram Bot QR Havolasi:'
                : 'Maxsus Mijoz Paneli Web App QR Havolasi:'}
            </div>
            <div className="text-xs font-mono break-all text-sky-500 font-bold">{activeUrl || 'Yuklanmoqda...'}</div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!activeQrImg}
              className="bg-red-600 hover:bg-red-500 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>QR Yuklab Olish (PNG)</span>
            </button>

            <button
              type="button"
              onClick={() => printElementById('ndgroup-client-qr-poster', 'NDGROUP_Mijoz_QR')}
              className={`font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 border cursor-pointer ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700'
                  : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
              }`}
            >
              <Printer className="w-4 h-4" />
              <span>Chop Etish (Stiker)</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className={`font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 border cursor-pointer ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
              }`}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Nusxalash</span>
            </button>

            {activeUrl && (
              <a
                href={activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 border ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-700'
                    : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Tekshirib Ochish</span>
              </a>
            )}
          </div>

          {qrMode === 'webapp' && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Eski QR stikerlarni bekor qilmoqchi bo&apos;lsangiz yangisini yarating:
              </span>
              <button
                type="button"
                onClick={handleRegenerate}
                disabled={isRegenerating}
                className={`text-[11px] font-bold px-3 py-1.5 rounded-lg border flex items-center gap-1.5 cursor-pointer ${
                  isDark
                    ? 'border-amber-500/40 text-amber-300 hover:bg-amber-500/10'
                    : 'border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                <span>QR Kodni Yangilash</span>
              </button>
            </div>
          )}

          {notice && (
            <div className="text-[11px] font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 rounded-xl">
              {notice}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
