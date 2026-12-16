import React, { useState, useEffect } from 'react';
import { TelegramApp } from './components/telegram/TelegramApp';
import { AdminLayout } from './components/admin/AdminLayout';
import { AnalyticsDashboard } from './components/admin/AnalyticsDashboard';
import { LinkoReportBuilder } from './components/admin/LinkoReportBuilder';
import { OrdersModule } from './components/admin/OrdersModule';
import { ClientsModule } from './components/admin/ClientsModule';
import { AktSverkaModule } from './components/admin/AktSverkaModule';
import { PaymentsModule } from './components/admin/PaymentsModule';
import { ProductManagement } from './components/admin/ProductManagement';
import { PricesModule } from './components/admin/PricesModule';
import { PrixodModule } from './components/admin/PrixodModule';
import { SpisatModule } from './components/admin/SpisatModule';
import { InventarizatsiyaModule } from './components/admin/InventarizatsiyaModule';
import { OstatkaModule } from './components/admin/OstatkaModule';
import { PromotionsModule } from './components/admin/PromotionsModule';
import { StaffModule } from './components/admin/StaffModule';
import { DeliveryModule } from './components/admin/DeliveryModule';
import { AICenter } from './components/admin/AICenter';
import { SecurityAuditModule } from './components/admin/SecurityAuditModule';
import { SystemSettingsModule } from './components/admin/SystemSettingsModule';
import { TerritoryManagementModule } from './components/admin/TerritoryManagementModule';
import { ImportTemplatesHub } from './components/admin/ImportTemplatesHub';
import { SalesDoctorModule } from './components/admin/SalesDoctorModule';
import { PartnerBrandsModule } from './components/admin/PartnerBrandsModule';
import { FlyerBuilderModule } from './components/admin/FlyerBuilderModule';
import { KeyRound, User, Send } from 'lucide-react';
import { motion } from 'motion/react';
import {
  adminLogin,
  adminLogout,
  fetchPublicBotInfo,
  detectAIStudioPreview,
  getClientQrToken,
} from './services/api';

function detectIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname || '/';
  return (
    path.startsWith('/admin') ||
    params.get('mode') === 'admin' ||
    params.get('admin') === '1' ||
    window.location.hash === '#admin'
  );
}

function detectLaunchedInsideTelegram(): boolean {
  if (typeof window === 'undefined') return false;
  const tgWebApp = (window as any).Telegram?.WebApp;
  return Boolean(tgWebApp?.initData && tgWebApp.initData.length > 0 && tgWebApp?.initDataUnsafe?.user?.id);
}

function detectGuideParam(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('guide') === '1';
}

export default function App() {
  const [isAdminRoute] = useState<boolean>(() => detectIsAdminRoute());
  const [isTelegramMiniApp, setIsTelegramMiniApp] = useState<boolean>(() => detectLaunchedInsideTelegram());
  const [isQrWebClient] = useState<boolean>(() => Boolean(getClientQrToken()));
  const [initialGuideOpen] = useState<boolean>(() => detectGuideParam());
  const [isAiStudioPreview] = useState<boolean>(() => detectAIStudioPreview());
  const [activeAdminTab, setActiveAdminTab] = useState<string>('salesdoc');

  // Server-backed Admin Authentication State
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [adminUserName, setAdminUserName] = useState<string>('Administrator');
  const [loginUsername, setLoginUsername] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  // Public Bot Info for Browser Lockout Screen
  const [botInfo, setBotInfo] = useState<{
    companyName: string;
    badge: string;
    botConfigured: boolean;
    botUsername: string | null;
    botFirstName: string | null;
  } | null>(null);

  useEffect(() => {
    if (isAdminRoute) return;

    const tgWebApp = (window as any).Telegram?.WebApp;
    if (tgWebApp?.initData && tgWebApp.initData.length > 0 && tgWebApp?.initDataUnsafe?.user?.id) {
      tgWebApp.ready?.();
      tgWebApp.expand?.();
      setIsTelegramMiniApp(true);
    } else {
      setIsTelegramMiniApp(false);
      fetchPublicBotInfo()
        .then((info) => setBotInfo(info))
        .catch(() => {});
    }
  }, [isAdminRoute]);

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = loginUsername.trim();
    const p = loginPassword.trim();
    if (!u || !p) {
      setAuthError("Login va Parol maydonlarini to'ldiring.");
      return;
    }
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await adminLogin(u, p);
      setAdminUserName(result.user?.name || u);
      setIsAdminAuthenticated(true);
      setLoginPassword('');
    } catch (err: any) {
      setAuthError(err?.message || "Login yoki parol noto'g'ri!");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLogout = async () => {
    await adminLogout();
    setIsAdminAuthenticated(false);
    setLoginPassword('');
  };

  // 1. DEDICATED ADMIN URL (/admin) — completely isolated from Client Mini App
  if (isAdminRoute) {
    if (!isAdminAuthenticated) {
      return (
        <div className="min-h-screen bg-[#0B0D11] flex items-center justify-center p-4 font-sans">
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#14171F] border border-neutral-800 rounded-3xl p-7 max-w-sm w-full space-y-5 shadow-2xl text-neutral-100"
          >
            <div className="text-center space-y-2.5">
              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.08 }}
                className="w-20 h-20 rounded-full bg-white p-0.5 ring-2 ring-red-600 mx-auto shadow-xl overflow-hidden"
              >
                <img
                  src="/brand/nd-logo.webp"
                  alt="Namdistribution group"
                  className="w-full h-full object-cover rounded-full"
                />
              </motion.div>
              <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-red-500">
                Namdistribution group (NDGROUP)
              </div>
              <div className="text-xs font-bold italic text-neutral-300">Doim yangi. Doim ND Group.</div>
              <h1 className="font-extrabold text-lg text-white tracking-tight">
                Admin Panelga Kirish
              </h1>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Savdo, ombor boshqaruvi va SalesDoctor integratsiyasi uchun administrator login va parolini kiriting.
              </p>
            </div>

            <form onSubmit={handleAdminLoginSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-neutral-300 mb-1">Admin Login:</label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-3 text-neutral-500" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="Login kiriting"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    className="w-full bg-[#0B0D11] text-white font-mono font-bold text-xs pl-10 pr-4 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-300 mb-1">Maxfiy Parol:</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3.5 top-3 text-neutral-500" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="Parol kiriting"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full bg-[#0B0D11] text-white font-mono font-bold text-xs pl-10 pr-4 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              {authError && (
                <div className="bg-red-950/70 border border-red-800 text-red-200 p-2.5 rounded-xl text-[11px] font-medium text-center">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-extrabold py-3 rounded-xl text-xs shadow-lg shadow-red-600/20 cursor-pointer transition-colors"
              >
                {isLoggingIn ? 'Tekshirilmoqda...' : 'Tizimga Kirish'}
              </button>
            </form>
          </motion.div>
        </div>
      );
    }

    return (
      <AdminLayout
        activeTab={activeAdminTab}
        setActiveTab={setActiveAdminTab}
        onLogout={handleAdminLogout}
        adminName={adminUserName}
      >
        {activeAdminTab === 'salesdoc' && <SalesDoctorModule />}
        {activeAdminTab === 'dashboard' && <AnalyticsDashboard />}
        {activeAdminTab === 'linko_report' && <LinkoReportBuilder />}
        {activeAdminTab === 'orders' && <OrdersModule />}
        {activeAdminTab === 'clients' && <ClientsModule />}
        {activeAdminTab === 'territories' && <TerritoryManagementModule />}
        {activeAdminTab === 'akt_sverka' && <AktSverkaModule />}
        {activeAdminTab === 'payments' && <PaymentsModule />}
        {activeAdminTab === 'products' && <ProductManagement />}
        {activeAdminTab === 'prices' && <PricesModule />}
        {activeAdminTab === 'prixod' && <PrixodModule />}
        {activeAdminTab === 'spisat' && <SpisatModule />}
        {activeAdminTab === 'inventarizatsiya' && <InventarizatsiyaModule />}
        {activeAdminTab === 'ostatka' && <OstatkaModule />}
        {activeAdminTab === 'promotions' && <PromotionsModule />}
        {activeAdminTab === 'partner_brands' && <PartnerBrandsModule />}
        {activeAdminTab === 'flyer' && <FlyerBuilderModule />}
        {activeAdminTab === 'staff' && <StaffModule />}
        {activeAdminTab === 'delivery' && <DeliveryModule />}
        {activeAdminTab === 'ai' && <AICenter />}
        {activeAdminTab === 'import_templates' && <ImportTemplatesHub />}
        {activeAdminTab === 'settings' && <SystemSettingsModule />}
        {activeAdminTab === 'security' && <SecurityAuditModule />}
      </AdminLayout>
    );
  }

  // 2. CLIENT MINI APP / QR WEB APP ROUTE (/) — Allowed inside Telegram Mini App, via special Client QR code, or AI Studio IDE Preview
  if (!isTelegramMiniApp && !isQrWebClient && !isAiStudioPreview) {
    return (
      <div className="min-h-screen bg-[#0B0D11] flex items-center justify-center p-4 font-sans text-neutral-100">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="bg-[#14171F] border border-neutral-800 rounded-3xl p-7 max-w-md w-full text-center space-y-5 shadow-2xl"
        >
          <motion.div
            initial={{ scale: 0.72, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.08 }}
            className="w-24 h-24 rounded-full bg-white p-0.5 ring-2 ring-red-600 mx-auto shadow-xl overflow-hidden"
          >
            <img
              src="/brand/nd-logo.webp"
              alt="Namdistribution group"
              className="w-full h-full object-cover rounded-full"
            />
          </motion.div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-red-500">
              {botInfo?.companyName || 'Namdistribution group'} · {botInfo?.badge || 'NDGROUP'}
            </div>
            <div className="text-xs font-bold italic text-neutral-300">Doim yangi. Doim ND Group.</div>
            <h1 className="text-xl font-extrabold text-white">
              Mijoz Paneliga Kirish
            </h1>
            <p className="text-xs text-neutral-400 leading-relaxed pt-1">
              Ushbu mijozlar buyurtma tizimidan foydalanish uchun rasmiy Telegram botimizni oching yoki korxonaning maxsus QR kodini skanerlang.
            </p>
          </div>

          {botInfo?.botUsername ? (
            <a
              href={`https://t.me/${botInfo.botUsername}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-red-600 hover:bg-red-500 text-white font-extrabold py-3.5 px-5 rounded-2xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-red-600/20 transition-all"
            >
              <Send className="w-4 h-4" />
              <span>Telegram Botni Ochish (@{botInfo.botUsername})</span>
            </a>
          ) : (
            <div className="bg-[#0B0D11] border border-neutral-800 rounded-2xl p-3.5 text-[11px] text-neutral-400">
              Telegram Mini App boti hali sozlanmagan. Administrator bilan bog&apos;laning.
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  // 3. INSIDE TELEGRAM MINI APP / QR WEB APP (or AI Studio Preview) — Render Client-Only UI
  return (
    <div className="h-dvh w-full bg-[#F5F6F8] flex flex-col overflow-hidden font-sans">
      <TelegramApp initialGuideOpen={initialGuideOpen} />
    </div>
  );
}
