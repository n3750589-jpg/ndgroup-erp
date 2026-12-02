import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  TrendingUp,
  Brain,
  Send,
  MessageSquare,
  Bot,
  ShieldCheck,
  CheckCircle2,
  Radio,
  SendHorizontal,
  Save,
  Key,
  HelpCircle,
  Trash2,
  UserPlus,
  Film,
  Upload,
  Link2,
} from 'lucide-react';
import { TelegramAdminEntry } from '../../types';
import { ClientQrPoster } from './ClientQrPoster';
import {
  fetchSalesForecast,
  generateMarketingCampaign,
  fetchTelegramConfig,
  saveTelegramConfig,
  resetTelegramConfig,
  sendTelegramTestNotification,
  askAdminAi,
  saveTelegramGuideVideo,
  deleteTelegramGuideVideo,
} from '../../services/api';

export const AICenter: React.FC = () => {
  const [forecastData, setForecastData] = useState<any>(null);
  const [loadingForecast, setLoadingForecast] = useState(false);

  // Telegram Multi-Admin Config State
  const [telegramConfig, setTelegramConfig] = useState<any>(null);
  const [botTokenInput, setBotTokenInput] = useState('');
  const [adminsList, setAdminsList] = useState<TelegramAdminEntry[]>([]);
  const [newAdminChatId, setNewAdminChatId] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [customWebAppUrlInput, setCustomWebAppUrlInput] = useState('');
  const [savingTelegramCredentials, setSavingTelegramCredentials] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [telegramTestStatus, setTelegramTestStatus] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [campaignNotice, setCampaignNotice] = useState<string | null>(null);
  const [guideVideoUrlInput, setGuideVideoUrlInput] = useState('');
  const [guideVideoFileIdInput, setGuideVideoFileIdInput] = useState('');
  const [savingGuideVideo, setSavingGuideVideo] = useState(false);

  // Marketing Generator State
  const [topic, setTopic] = useState('Yangi partiya va mijozlar uchun chegirmalar');

  // Admin AI Chatbot Assistant State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiChatMessages, setAiChatMessages] = useState<Array<{ sender: 'admin' | 'ai'; text: string; time: string }>>([
    {
      sender: 'ai',
      text: "Assalomu alaykum, Admin! Men Namdistribution group (NDGROUP) tizimining AI tahlilchisiman. Haqiqiy ombor, qarzdorlik va buyurtma ma'lumotlari asosida tahlil beraman.",
      time: 'Hozir',
    },
  ]);
  const [isAiChatLoading, setIsAiChatLoading] = useState(false);

  const handleSendAiPrompt = async (promptText?: string) => {
    const textToSend = promptText || aiPrompt;
    if (!textToSend.trim()) return;

    const userMsg = {
      sender: 'admin' as const,
      text: textToSend,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setAiChatMessages((prev) => [...prev, userMsg]);
    if (!promptText) setAiPrompt('');
    setIsAiChatLoading(true);

    try {
      const res = await askAdminAi(textToSend);
      setAiChatMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: res.text || 'Javob olinmadi.',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err: any) {
      setAiChatMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: `Xatolik: ${err?.message || "AI xizmatiga ulanib bo'lmadi."}`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsAiChatLoading(false);
    }
  };

  const [channel, setChannel] = useState<'telegram' | 'sms' | 'email'>('telegram');
  const [targetAudience, setTargetAudience] = useState("Barcha hamkor do'konlar");
  const [generatedCampaign, setGeneratedCampaign] = useState<any>(null);
  const [loadingCampaign, setLoadingCampaign] = useState(false);

  useEffect(() => {
    loadForecast();
    loadTelegramConfig();
  }, []);

  const loadForecast = async () => {
    setLoadingForecast(true);
    try {
      const data = await fetchSalesForecast();
      setForecastData(data);
    } catch (e: any) {
      setForecastData({ forecast: [], overallAiSummary: e?.message || 'Prognoz yuklanmadi.' });
    } finally {
      setLoadingForecast(false);
    }
  };

  const loadTelegramConfig = async () => {
    try {
      const config = await fetchTelegramConfig();
      setTelegramConfig(config);
      setBotTokenInput('');
      setAdminsList(Array.isArray(config.admins) ? config.admins : []);
      if (config.customWebAppUrl) setCustomWebAppUrlInput(config.customWebAppUrl);
      if (config.guideVideo?.url) setGuideVideoUrlInput(config.guideVideo.url);
      if (config.guideVideo?.fileId) setGuideVideoFileIdInput(config.guideVideo.fileId);
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddAdminEntry = () => {
    const cleanId = newAdminChatId.trim();
    if (!/^-?\d+$/.test(cleanId)) {
      setTelegramTestStatus("⚠️ Chat ID faqat raqamlardan iborat bo'lishi kerak (masalan: 123456789).");
      return;
    }
    if (adminsList.some((a) => a.chatId === cleanId)) {
      setTelegramTestStatus('⚠️ Ushbu Chat ID ro‘yxatda allaqachon mavjud.');
      return;
    }
    setAdminsList((prev) => [
      ...prev,
      {
        chatId: cleanId,
        name: newAdminName.trim() || `Admin ${prev.length + 1}`,
        active: true,
      },
    ]);
    setNewAdminChatId('');
    setNewAdminName('');
    setTelegramTestStatus(null);
  };

  const handleToggleAdminActive = (chatId: string) => {
    setAdminsList((prev) =>
      prev.map((a) => (a.chatId === chatId ? { ...a, active: !a.active } : a))
    );
  };

  const handleRemoveAdmin = (chatId: string) => {
    setAdminsList((prev) => prev.filter((a) => a.chatId !== chatId));
  };

  const handleSaveTelegramCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTelegramCredentials(true);
    setTelegramTestStatus(null);
    try {
      const res = await saveTelegramConfig({
        botToken: botTokenInput.trim() || undefined,
        admins: adminsList,
        customWebAppUrl: customWebAppUrlInput,
      });
      setTelegramConfig(res);
      setAdminsList(Array.isArray(res.admins) ? res.admins : adminsList);
      setBotTokenInput('');
      if (res.botInfo) {
        setTelegramTestStatus(
          `✅ Bot saqlandi va faollashtirildi! Bot: @${res.botInfo.username} (${adminsList.filter((a) => a.active).length} ta faol admin)`
        );
      } else if (res.status === 'TOKEN_INVALID') {
        setTelegramTestStatus(`⚠️ Telegram Bot Token noto'g'ri. @BotFather tokenini tekshiring.`);
      } else {
        setTelegramTestStatus(`✅ Sozlamalar saqlandi.`);
      }
    } catch (err: any) {
      setTelegramTestStatus(`❌ Xatolik: ${err?.message || 'Sozlamalarni saqlashda xato.'}`);
    } finally {
      setSavingTelegramCredentials(false);
    }
  };

  const handleResetTelegram = async () => {
    setSavingTelegramCredentials(true);
    setTelegramTestStatus(null);
    try {
      const res = await resetTelegramConfig();
      setTelegramConfig(res);
      setBotTokenInput('');
      setAdminsList([]);
      setTelegramTestStatus('✅ Eski bot tokeni va barcha Telegram adminlar tozalandi.');
    } catch (err: any) {
      setTelegramTestStatus(`❌ Tozalashda xato: ${err?.message || ''}`);
    } finally {
      setSavingTelegramCredentials(false);
    }
  };

  const handleTestTelegramNotification = async () => {
    setTestingTelegram(true);
    setTelegramTestStatus(null);
    try {
      const result = await sendTelegramTestNotification();
      if (result.success) {
        const okCount = (result.results || []).filter((r: any) => r.ok).length;
        setTelegramTestStatus(`✅ ${okCount} ta faol adminga test xabari muvaffaqiyatli yuborildi!`);
      } else {
        setTelegramTestStatus(
          `⚠️ ${result.error || "Xabar yuborilmadi. Botga kirib /start bosing va Chat ID ni tekshiring."}`
        );
      }
    } catch (e: any) {
      setTelegramTestStatus(`❌ Xatolik: ${e?.message || 'Yuborilmadi.'}`);
    } finally {
      setTestingTelegram(false);
    }
  };

  const handleUploadGuideVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setTelegramTestStatus("⚠️ Video fayl 15 MB dan katta. Katta videoni Telegram botga yuborib izohiga /setvideo yozing yoki URL qo'ying.");
      return;
    }
    setSavingGuideVideo(true);
    setTelegramTestStatus(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await saveTelegramGuideVideo({
          videoBase64: String(reader.result || ''),
          mimeType: file.type || 'video/mp4',
          fileName: file.name,
        });
        setTelegramConfig(res);
        setTelegramTestStatus(`✅ Yo'riqnoma video fayli yuklandi: ${file.name}`);
      } catch (err: any) {
        setTelegramTestStatus(`❌ Video yuklashda xatolik: ${err?.message || ''}`);
      } finally {
        setSavingGuideVideo(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveGuideVideoLink = async () => {
    if (!guideVideoUrlInput.trim() && !guideVideoFileIdInput.trim()) {
      setTelegramTestStatus("⚠️ Video havola (URL) yoki Telegram File ID kiriting.");
      return;
    }
    setSavingGuideVideo(true);
    setTelegramTestStatus(null);
    try {
      const res = await saveTelegramGuideVideo({
        url: guideVideoUrlInput.trim() || undefined,
        fileId: guideVideoFileIdInput.trim() || undefined,
      });
      setTelegramConfig(res);
      setTelegramTestStatus("✅ Bot yo'riqnoma videosi saqlandi!");
    } catch (err: any) {
      setTelegramTestStatus(`❌ Xatolik: ${err?.message || ''}`);
    } finally {
      setSavingGuideVideo(false);
    }
  };

  const handleDeleteGuideVideo = async () => {
    setSavingGuideVideo(true);
    try {
      const res = await deleteTelegramGuideVideo();
      setTelegramConfig(res);
      setGuideVideoUrlInput('');
      setGuideVideoFileIdInput('');
      setTelegramTestStatus("✅ Maxsus yo'riqnoma video o'chirildi (standart qo'llanma ishlaydi).");
    } catch (err: any) {
      setTelegramTestStatus(`❌ O'chirishda xatolik: ${err?.message || ''}`);
    } finally {
      setSavingGuideVideo(false);
    }
  };

  const handleGenerateCampaign = async () => {
    setLoadingCampaign(true);
    setCampaignNotice(null);
    try {
      const result = await generateMarketingCampaign(topic, channel, targetAudience);
      setGeneratedCampaign(result);
    } catch (e: any) {
      setCampaignNotice(`❌ ${e?.message || 'AI xizmati javob bermadi.'}`);
    } finally {
      setLoadingCampaign(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-sky-900/60 via-slate-900 to-slate-900 p-6 rounded-3xl border border-sky-500/30 flex items-center justify-between shadow-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-bold text-slate-100">Namdistribution group (NDGROUP) Bot & AI Markazi</h2>
          </div>
          <p className="text-xs text-slate-400 max-w-xl">
            Ko'p adminli (Multi-Admin) Telegram Bot boshqaruvi va real ma'lumotlarga asoslangan talab tahlili.
          </p>
        </div>

        <button
          onClick={loadForecast}
          disabled={loadingForecast}
          className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-lg transition-all"
        >
          <Brain className="w-4 h-4" />
          <span>{loadingForecast ? "Tahlil qilinmoqda..." : 'Prognozni Yangilash'}</span>
        </button>
      </div>

      {/* Live Admin AI Interactive Assistant Chatbot */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center font-bold">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-100">Admin AI Tahlil Yordamchisi</h3>
              <p className="text-xs text-slate-400">
                Real ombor, mijozlar va buyurtmalar bazasi bo'yicha savollarga javob beradi.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          <span className="text-slate-400 text-[11px] font-bold">Tezkor so'rovlar:</span>
          {[
            'Ombor holati va mahsulotlar soni',
            'Buyurtmalar va mijozlar tahlili',
            'SalesDoctor integratsiya holati',
          ].map((promptText, idx) => (
            <button
              key={idx}
              onClick={() => handleSendAiPrompt(promptText)}
              className="bg-slate-950 hover:bg-slate-800 text-sky-400 border border-sky-500/30 font-medium px-3 py-1 rounded-xl text-[11px] transition-all"
            >
              {promptText}
            </button>
          ))}
        </div>

        <div className="bg-slate-950 rounded-2xl p-4 border border-slate-800 space-y-3 max-h-72 overflow-y-auto font-sans">
          {aiChatMessages.map((msg, i) => (
            <div key={i} className={`flex gap-3 text-xs ${msg.sender === 'admin' ? 'justify-end' : 'justify-start'}`}>
              {msg.sender === 'ai' && (
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0 font-bold text-[10px]">
                  AI
                </div>
              )}
              <div
                className={`max-w-[80%] rounded-2xl p-3 space-y-1 ${
                  msg.sender === 'admin'
                    ? 'bg-sky-600 text-white rounded-br-none'
                    : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-bl-none'
                }`}
              >
                <div className="text-[11px] leading-relaxed whitespace-pre-wrap">{msg.text}</div>
                <div className="text-[9px] opacity-60 text-right">{msg.time}</div>
              </div>
            </div>
          ))}

          {isAiChatLoading && (
            <div className="flex gap-2 items-center text-amber-400 text-xs font-bold animate-pulse">
              <Sparkles className="w-4 h-4" />
              <span>AI tahlil qilmoqda...</span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendAiPrompt();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            placeholder="Savol yoki tahlil buyrug'ini kiriting..."
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            className="flex-1 bg-slate-950 text-slate-100 border border-slate-800 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-amber-500 font-medium"
          />
          <button
            type="submit"
            disabled={isAiChatLoading || !aiPrompt.trim()}
            className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" />
            <span>Yuborish</span>
          </button>
        </form>
      </div>

      {/* Multi-Admin Telegram Bot Management Hub */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-800 pb-3 gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/10 border border-sky-500/30 text-sky-400 flex items-center justify-center font-bold">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-100 flex items-center gap-2 flex-wrap">
                <span>Yangi Telegram Bot & Multi-Admin Boshqaruvi</span>
                <span
                  className={`border text-[10px] px-2 py-0.5 rounded-full font-mono flex items-center gap-1 ${
                    telegramConfig?.status === 'ACTIVE_POLLING'
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                  }`}
                >
                  <Radio className="w-3 h-3" />
                  {telegramConfig?.status || 'NOT_CONFIGURED'}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Yangi bot tokenini ulang va bir nechta Telegram Admin Chat ID qo'shing (barcha faol adminlarga zakaz boradi).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowInstructions(!showInstructions)}
              className="bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 border border-slate-700"
            >
              <HelpCircle className="w-4 h-4 text-sky-400" />
              <span>Qo'llanma</span>
            </button>

            <button
              type="button"
              onClick={handleResetTelegram}
              disabled={savingTelegramCredentials}
              className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eski Botni Tozalash</span>
            </button>

            <button
              type="button"
              onClick={handleTestTelegramNotification}
              disabled={testingTelegram}
              className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-2 shadow-lg"
            >
              <SendHorizontal className="w-4 h-4" />
              <span>{testingTelegram ? 'Yuborilmoqda...' : 'Adminlarga Test Xabari'}</span>
            </button>
          </div>
        </div>

        {showInstructions && (
          <div className="bg-slate-950 border border-sky-500/30 p-4 rounded-2xl text-xs text-slate-300 space-y-2 font-sans">
            <h4 className="font-extrabold text-sky-400 text-xs">Yangi Bot va Ko'p Adminlarni Ulash:</h4>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
              <li>@BotFather da yangi bot yarating va API Tokenni quyidagi maydonga kiriting.</li>
              <li>Har bir admin botga kirib <code>/start</code> yoki <code>/myid</code> yuborsin — Chat ID ni oling.</li>
              <li>Pastdagi "Telegram Adminlar Ro'yxati" bo'limidan istalgancha admin ID qo'shing va saqlang.</li>
              <li>Mini App havolasi endi faqat Telegram ichida ochiladi (tashqi brauzerlarda bloklanadi).</li>
              <li>Admin veb-paneli alohida URL manzilda ishlaydi: <code>{telegramConfig?.adminPanelUrl || '/admin'}</code></li>
            </ol>
          </div>
        )}

        <form onSubmit={handleSaveTelegramCredentials} className="space-y-4 bg-slate-950 p-4 rounded-2xl border border-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-slate-200 flex items-center justify-between">
                <span className="flex items-center gap-1 text-sky-400">
                  <Key className="w-3.5 h-3.5" />
                  <span>Telegram Bot Token (@BotFather):</span>
                </span>
                {telegramConfig?.botInfo ? (
                  <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                    @{telegramConfig.botInfo.username}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400">
                    {telegramConfig?.botTokenConfigured ? 'Saqlangan' : 'Kiritilmagan'}
                  </span>
                )}
              </label>
              <input
                type="password"
                placeholder={
                  telegramConfig?.botTokenConfigured
                    ? `Hozirgi token: ${telegramConfig.botTokenPrefix || '***'} (yangilash uchun kiriting)`
                    : 'Masalan: 1234567890:AAH...'
                }
                value={botTokenInput}
                onChange={(e) => setBotTokenInput(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 font-mono text-xs p-2.5 rounded-xl focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-extrabold text-slate-200 flex items-center justify-between">
                <span className="flex items-center gap-1 text-emerald-400">
                  <Radio className="w-3.5 h-3.5" />
                  <span>Mini App Public URL (Ixtiyoriy):</span>
                </span>
              </label>
              <input
                type="url"
                placeholder="https://domen.uz (Bo'sh qoldirilsa avtomatik olinadi)"
                value={customWebAppUrlInput}
                onChange={(e) => setCustomWebAppUrlInput(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 font-mono text-xs p-2.5 rounded-xl focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Multi-Admin List Builder */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-amber-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Telegram Adminlar Ro'yxati ({adminsList.length} ta)</span>
              </span>
              <span className="text-[10px] text-slate-400">Buyurtmalar barcha faol adminlarga boradi</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Chat ID (masalan: 123456789)"
                value={newAdminChatId}
                onChange={(e) => setNewAdminChatId(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-slate-100 font-mono text-xs p-2 rounded-xl focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                placeholder="Admin ismi (masalan: Sardor)"
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-slate-100 text-xs p-2 rounded-xl focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={handleAddAdminEntry}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-3 py-2 rounded-xl flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Admin Qo'shish</span>
              </button>
            </div>

            {adminsList.length === 0 ? (
              <div className="text-[11px] text-slate-500 text-center py-3 border border-dashed border-slate-800 rounded-xl">
                Hali birorta Telegram admin qo'shilmagan.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {adminsList.map((adm) => (
                  <div
                    key={adm.chatId}
                    className="flex items-center justify-between bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-2 h-2 rounded-full ${adm.active ? 'bg-emerald-400' : 'bg-slate-600'}`}
                      />
                      <div>
                        <span className="font-bold text-slate-100">{adm.name}</span>
                        <span className="text-[11px] font-mono text-sky-400 ml-2">ID: {adm.chatId}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleAdminActive(adm.chatId)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                          adm.active
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {adm.active ? 'Faol' : 'O‘chirilgan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveAdmin(adm.chatId)}
                        className="p-1 text-rose-400 hover:bg-rose-500/10 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Faqat ro'yxatdagi faol adminlar Telegramda zakazlarni boshqara oladi</span>
            </div>

            <button
              type="submit"
              disabled={savingTelegramCredentials}
              className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-lg shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>{savingTelegramCredentials ? 'Saqlanmoqda...' : 'Saqlash va Faollashtirish'}</span>
            </button>
          </div>
        </form>

        {telegramTestStatus && (
          <div className="bg-slate-950 p-3 rounded-xl border border-slate-700 text-xs text-sky-300 font-medium">
            {telegramTestStatus}
          </div>
        )}

        <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="space-y-1 text-slate-400">
            <div>
              <span className="font-bold text-slate-200">Telegram Mini App URL (Mijoz):</span>{' '}
              <code className="text-sky-400 font-mono">
                {telegramConfig?.webAppUrl || (typeof window !== 'undefined' ? `${window.location.origin}/` : '/')}
              </code>
            </div>
            <div>
              <span className="font-bold text-slate-200">Alohida Admin Panel URL:</span>{' '}
              <code className="text-emerald-400 font-mono">
                {telegramConfig?.adminPanelUrl || (typeof window !== 'undefined' ? `${window.location.origin}/admin` : '/admin')}
              </code>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const url = telegramConfig?.webAppUrl || `${window.location.origin}/`;
              navigator.clipboard?.writeText(url).catch(() => {});
              setTelegramTestStatus(`📋 Mini App havolasi nusxalandi: ${url}`);
            }}
            className="bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold px-3 py-1.5 rounded-lg border border-slate-700"
          >
            Havolani Nusxalash
          </button>
        </div>

        {/* Bot Tutorial Video Manager */}
        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
                <Film className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-extrabold text-white">Botdan Foydalanish Yo&apos;riqnoma Videosi</h4>
                <p className="text-[11px] text-slate-400">
                  Mijoz botga <code>/start</code> bosganda avtomatik yuboriladi. (Shuningdek, admin botga video tashlab <code>/setvideo</code> yozsa ham saqlanadi)
                </p>
              </div>
            </div>

            {telegramConfig?.guideVideo?.configured && (
              <span className="text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-full">
                ✅ Video ulangan ({telegramConfig.guideVideo.fileName || 'Tayyor'})
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">1. Video Fayl Yuklash (.MP4, max 15MB):</label>
              <label className="w-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 font-bold text-xs px-3 py-2.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{savingGuideVideo ? 'Yuklanmoqda...' : 'Kompyuter / Telefondan Tanlash'}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleUploadGuideVideoFile}
                  disabled={savingGuideVideo}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">2. Yoki Video Havola (HTTPS .mp4 URL):</label>
              <input
                type="url"
                placeholder="https://.../qollanma.mp4"
                value={guideVideoUrlInput}
                onChange={(e) => setGuideVideoUrlInput(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 font-mono text-xs p-2.5 rounded-xl focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">3. Yoki Telegram File ID:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="BAACAgIAAxk..."
                  value={guideVideoFileIdInput}
                  onChange={(e) => setGuideVideoFileIdInput(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 text-slate-100 font-mono text-xs p-2.5 rounded-xl focus:outline-none focus:border-sky-500 min-w-0"
                />
                <button
                  type="button"
                  onClick={handleSaveGuideVideoLink}
                  disabled={savingGuideVideo}
                  className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold px-3 py-2 rounded-xl text-xs flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Saqlash</span>
                </button>
              </div>
            </div>
          </div>

          {telegramConfig?.guideVideo?.configured && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleDeleteGuideVideo}
                disabled={savingGuideVideo}
                className="text-[11px] font-bold text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Yuklangan Videoni O&apos;chirish</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Special Client QR Code Poster Section */}
      <ClientQrPoster theme="dark" />


      {/* Grid: Forecast & AI Marketing */}
      <div className="grid grid-cols-2 gap-6">
        {/* Left - Demand & Sales Forecast Table */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
          <div>
            <h3 className="font-bold text-sm text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>AI Sales & Demand Prediction (7 Kunlik)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {forecastData?.overallAiSummary || 'Tahlil qilinmoqda...'}
            </p>
          </div>

          <div className="space-y-2.5 max-h-[450px] overflow-y-auto pr-1">
            {forecastData?.forecast?.map((f: any) => (
              <div
                key={f.productId}
                className="bg-slate-950 p-3 rounded-2xl border border-slate-800 space-y-2 text-xs"
              >
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-100">{f.productName}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      f.riskOfStockout === 'High'
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        : f.riskOfStockout === 'Medium'
                        ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    }`}
                  >
                    Xavf: {f.riskOfStockout}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-400 bg-slate-900/80 p-2 rounded-xl">
                  <div>Qoldiq: <strong className="text-slate-200">{f.currentStock}</strong></div>
                  <div>Kutilayotgan talab: <strong className="text-sky-400">{f.predictedDemandNext7Days}</strong></div>
                  <div>Zaxira tavsiyasi: <strong className="text-emerald-400">+{f.recommendedRestock}</strong></div>
                </div>

                <p className="text-[11px] text-slate-300 font-medium italic">
                  💡 {f.suggestedActionUz}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Right - AI Marketing Campaign Generator */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <h3 className="font-bold text-sm text-slate-100 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-sky-400" />
                <span>AI Automated Marketing Generator</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Telegram Postlar, SMS reklama va Email targ'ibot matnlarini Gemini AI bilan avto-yaratish
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Aksiya yoki reklama mavzusi:</label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full bg-slate-950 text-slate-100 p-2.5 rounded-xl border border-slate-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Kanal:</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as any)}
                    className="w-full bg-slate-950 text-slate-100 p-2.5 rounded-xl border border-slate-700"
                  >
                    <option value="telegram">Telegram Post / Bot Message</option>
                    <option value="sms">SMS Marketing</option>
                    <option value="email">Email Newsletter</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Maqsadli Auditoriya:</label>
                  <input
                    type="text"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    className="w-full bg-slate-950 text-slate-100 p-2.5 rounded-xl border border-slate-700"
                  />
                </div>
              </div>

              <button
                onClick={handleGenerateCampaign}
                disabled={loadingCampaign}
                className="w-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold py-2.5 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>{loadingCampaign ? 'AI Yozmoqda...' : 'Reklama Matnini Generatsiya Qilish'}</span>
              </button>
            </div>

            {/* Generated Campaign Output */}
            {generatedCampaign && (
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between items-center text-sky-400 font-bold">
                  <span>{generatedCampaign.title}</span>
                  <span className="text-emerald-400">Tavsiya etilgan chegirma: {generatedCampaign.suggestedDiscount}</span>
                </div>
                <p className="text-slate-300 leading-relaxed whitespace-pre-wrap font-sans bg-slate-900 p-3 rounded-xl border border-slate-800">
                  {generatedCampaign.content}
                </p>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-slate-400 italic">{generatedCampaign.callToAction}</span>
                  <button
                    onClick={() => setCampaignNotice('Xabarnoma barcha Telegram foydalanuvchilariga yuborishga tayyor!')}
                    className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-1.5 rounded-xl flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Yuborish (Send)</span>
                  </button>
                </div>
                {campaignNotice && (
                  <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-3 py-2 rounded-xl text-[11px] font-medium">
                    {campaignNotice}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
