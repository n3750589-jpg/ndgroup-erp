import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Users,
  ShoppingBag,
  UserCheck,
  Building2,
  Wallet,
  Bell,
  Settings,
  ChevronDown,
  Package,
  FileSpreadsheet,
  FileText,
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardCheck,
  Layers,
  Truck,
  Sparkles,
  ShieldCheck,
  Tag,
  Star,
  Plus,
  Download,
  X,
  CheckCircle2,
  AlertTriangle,
  User,
  Check,
  Database,
  Sliders,
  MapPin,
  LogOut,
  RefreshCw,
  Award,
  QrCode,
} from 'lucide-react';
import { Branch, Order, Product } from '../../types';
import { motion, AnimatePresence } from 'motion/react';
import { fetchBranches, fetchOrders, fetchProducts, fetchSettings, updateSettings } from '../../services/api';
import { getStoreSettings, saveStoreSettings, StoreSettings } from '../../utils/storeSettings';

interface AdminLayoutProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onLogout: () => void;
  adminName?: string;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  activeTab,
  setActiveTab,
  onLogout,
  adminName,
  children,
}) => {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<string>('Namdistribution group');

  // Store Settings State (Editable by Admin)
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() => getStoreSettings());
  const [storeNameInput, setStoreNameInput] = useState<string>(storeSettings.storeName);
  const [storeBadgeInput, setStoreBadgeInput] = useState<string>(storeSettings.storeBadge);
  const [companyInfoInput, setCompanyInfoInput] = useState<string>('');
  const [contactPhoneInput, setContactPhoneInput] = useState<string>('');

  // Interactive Modal States
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isUserProfileOpen, setIsUserProfileOpen] = useState(false);
  const [isWorkspaceDropdownOpen, setIsWorkspaceDropdownOpen] = useState(false);
  const [starredModules, setStarredModules] = useState<string[]>(['products', 'orders', 'salesdoc']);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadAlertData = () => {
    Promise.all([
      fetchBranches().catch(() => []),
      fetchOrders().catch(() => []),
      fetchProducts().catch(() => []),
      fetchSettings().catch(() => null),
    ]).then(([b, o, p, st]) => {
      setBranches(b);
      setOrders(o);
      setProducts(p);
      if (st) {
        if (st.companyName) setStoreNameInput(st.companyName);
        if (st.companyInfoText !== undefined) setCompanyInfoInput(st.companyInfoText);
        if (st.contactPhone !== undefined) setContactPhoneInput(st.contactPhone);
      }
    });
  };

  useEffect(() => {
    loadAlertData();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const toggleStarModule = (tabId: string) => {
    if (starredModules.includes(tabId)) {
      setStarredModules(starredModules.filter((id) => id !== tabId));
      showToast("Bo'lim izbranniydan olib tashlandi");
    } else {
      setStarredModules([...starredModules, tabId]);
      showToast("Bo'lim izbranniyga qo'shildi");
    }
  };

  // Dynamic real notifications computed from live state
  const pendingOrders = orders.filter((o) => o.orderStatus === 'pending');
  const lowStockProducts = products.filter((p) => {
    const total = (Object.values(p.stockByBranch || {}) as number[]).reduce((a, b) => a + Number(b || 0), 0);
    return total <= (p.minStockAlert || 0);
  });
  const totalNotificationsCount = pendingOrders.length + (lowStockProducts.length > 0 ? 1 : 0);

  // Handle "Добавить" button dynamically based on active tab
  const handleUniversalAdd = () => {
    if (activeTab === 'products') {
      const btn = document.getElementById('tradeuz-add-product-trigger');
      if (btn) btn.click();
    } else if (activeTab === 'salesdoc') {
      showToast("SalesDoctor bo'limidan sinxronlashni boshlang");
    } else {
      showToast(`"${activeTab}" bo'limi ichidagi qo'shish tugmasidan foydalaning`);
    }
  };

  const sfaModules = [
    {
      id: 'analytics',
      label: 'Аналитика',
      icon: TrendingUp,
      defaultTab: 'dashboard',
      subItems: [
        { id: 'dashboard', label: 'Tahliliy Dashbord', icon: TrendingUp },
        { id: 'linko_report', label: 'Конструктор Отчетов', icon: FileSpreadsheet },
      ],
    },
    {
      id: 'clients',
      label: 'Клиенты',
      icon: Users,
      defaultTab: 'clients',
      subItems: [
        { id: 'clients', label: 'Mijozlar Bazasi (CRM)', icon: Users },
        { id: 'territories', label: 'Teritoriyalar (Hududlar)', icon: MapPin },
        { id: 'akt_sverka', label: 'Akt Sverka (Solishtirma)', icon: FileText },
        { id: 'promotions', label: 'Aksiya va Chegirmalar', icon: Tag },
        { id: 'partner_brands', label: 'Hamkor Brendlar', icon: Award },
        { id: 'flyer', label: 'A4 Flayer Yaratish', icon: QrCode },
      ],
    },
    {
      id: 'sales',
      label: 'Продажи',
      icon: ShoppingBag,
      defaultTab: 'orders',
      subItems: [{ id: 'orders', label: 'Buyurtmalar va Savdo', icon: FileSpreadsheet }],
    },
    {
      id: 'staff',
      label: 'Персонал',
      icon: UserCheck,
      defaultTab: 'staff',
      subItems: [
        { id: 'staff', label: 'Xodimlar va Agentlar', icon: UserCheck },
        { id: 'delivery', label: 'Kuryerlar va GPS', icon: Truck },
      ],
    },
    {
      id: 'warehouse',
      label: 'Склад',
      icon: Building2,
      defaultTab: 'products',
      subItems: [
        { id: 'products', label: 'Mahsulotlar Katalogi', icon: Package },
        { id: 'prices', label: 'Narxlar va Narxlash', icon: Tag },
        { id: 'prixod', label: 'Prixod (Kirim)', icon: ArrowDownLeft },
        { id: 'spisat', label: 'Spisat (Chiqim)', icon: ArrowUpRight },
        { id: 'inventarizatsiya', label: 'Inventarizatsiya', icon: ClipboardCheck },
        { id: 'ostatka', label: 'Ombor Qoldiqlari (Ostatka)', icon: Layers },
      ],
    },
    {
      id: 'finance',
      label: 'Финансы',
      icon: Wallet,
      defaultTab: 'payments',
      subItems: [{ id: 'payments', label: "Kassa va To'lovlar", icon: Wallet }],
    },
    {
      id: 'salesdoc_mod',
      label: 'SalesDoctor',
      icon: Database,
      defaultTab: 'salesdoc',
      subItems: [
        { id: 'salesdoc', label: 'SalesDoctor API V2 Sinxronizatsiya', icon: Database },
        { id: 'ai', label: 'Telegram Bot & AI Markazi', icon: Sparkles },
        { id: 'import_templates', label: 'Import Shablonlari (CSV)', icon: Download },
        { id: 'settings', label: 'Tizim Sozlamalari (Limitlar)', icon: Sliders },
        { id: 'security', label: 'Xavfsizlik va Audit', icon: ShieldCheck },
      ],
    },
  ];

  const currentModule =
    sfaModules.find((m) => m.subItems.some((sub) => sub.id === activeTab)) || sfaModules[4];

  const activeSubItem = currentModule.subItems.find((sub) => sub.id === activeTab);
  const breadcrumbTitle = activeSubItem ? activeSubItem.label : 'Mahsulotlar';
  const isCurrentStarred = starredModules.includes(activeTab);

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-neutral-900 flex flex-col font-sans text-xs selection:bg-red-600 selection:text-white relative">
      {/* Toast Popup Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#111318] text-white px-4 py-2.5 rounded-xl border border-neutral-800 shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* 1. TOP NAV BAR */}
      <header className="bg-[#111318] text-white px-3 py-1.5 flex items-center justify-between sticky top-0 z-40 border-b border-neutral-800 shadow-md h-12">
        {/* Left Side: Logo & Workspace Selector */}
        <div className="flex items-center gap-3 relative">
          <button
            onClick={() => setIsWorkspaceDropdownOpen(!isWorkspaceDropdownOpen)}
            className="flex items-center gap-2 hover:bg-neutral-800/80 px-2 py-1 rounded-lg transition-colors"
          >
            <img
              src="/brand/nd-logo.webp"
              alt="Namdistribution group"
              className="w-7 h-7 rounded-full object-cover bg-white ring-1 ring-red-600 shrink-0"
            />
            <span className="font-extrabold text-sm tracking-tight text-white font-mono whitespace-nowrap">
              {storeSettings.storeBadge || 'NDGROUP'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
          </button>

          {isWorkspaceDropdownOpen && (
            <div className="absolute top-10 left-0 bg-[#181B22] border border-neutral-800 rounded-xl shadow-2xl p-2 w-60 z-50 text-xs space-y-1">
              <div className="text-[10px] text-red-400 font-bold uppercase tracking-wider px-2 py-1">
                Korxona & Filiallar ({branches.length}):
              </div>
              {['Namdistribution group', ...branches.map((b) => b.name)].map((ws) => (
                <button
                  key={ws}
                  onClick={() => {
                    setActiveWorkspace(ws);
                    setIsWorkspaceDropdownOpen(false);
                    showToast(`Ish zonasi tanlandi: ${ws}`);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors ${
                    activeWorkspace === ws
                      ? 'bg-red-600 text-white font-bold'
                      : 'text-neutral-300 hover:bg-neutral-800'
                  }`}
                >
                  <span className="truncate">{ws}</span>
                  {activeWorkspace === ws && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              ))}
            </div>
          )}

          <div className="h-4 w-px bg-neutral-800 hidden sm:block"></div>

          <div className="hidden sm:flex items-center gap-1 text-[11px] text-neutral-300">
            <span className="font-semibold">{activeWorkspace}</span>
          </div>
        </div>

        {/* Center: Main Navigation Icons & Labels */}
        <nav className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar mx-2">
          {sfaModules.map((mod) => {
            const Icon = mod.icon;
            const isModuleActive = mod.subItems.some((sub) => sub.id === activeTab);

            return (
              <button
                key={mod.id}
                onClick={() => setActiveTab(mod.defaultTab)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all whitespace-nowrap text-[12px] font-medium ${
                  isModuleActive
                    ? 'bg-red-600 text-white font-bold shadow-sm'
                    : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isModuleActive ? 'text-white' : 'text-neutral-400'}`} />
                <span>{mod.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Side: Bell, Settings, User Profile, Logout */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Bell Notifications (Real data only) */}
          <div className="relative">
            <button
              onClick={() => {
                loadAlertData();
                setIsNotificationsOpen(!isNotificationsOpen);
              }}
              className="p-1.5 text-neutral-300 hover:text-white rounded hover:bg-neutral-800 transition-colors relative"
              title="Real Tizim Bildirishnomalari"
            >
              <Bell className="w-4 h-4" />
              {totalNotificationsCount > 0 && (
                <span className="w-2 h-2 bg-red-500 rounded-full absolute top-1 right-1" />
              )}
            </button>

            {isNotificationsOpen && (
              <div className="absolute right-0 top-10 bg-[#14171F] border border-neutral-800 text-neutral-200 rounded-2xl shadow-2xl p-4 w-80 z-50 space-y-3">
                <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                  <h4 className="font-bold text-xs text-white flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-red-500" />
                    <span>Bildirishnomalar ({totalNotificationsCount})</span>
                  </h4>
                  <button
                    onClick={() => setIsNotificationsOpen(false)}
                    className="text-neutral-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {pendingOrders.slice(0, 3).map((ord) => (
                    <div
                      key={ord.id}
                      onClick={() => {
                        setActiveTab('orders');
                        setIsNotificationsOpen(false);
                      }}
                      className="bg-red-500/10 border border-red-500/20 p-2.5 rounded-xl space-y-1 cursor-pointer hover:bg-red-500/20"
                    >
                      <div className="flex items-center justify-between text-red-400 font-bold text-[11px]">
                        <span className="flex items-center gap-1">
                          <ShoppingBag className="w-3 h-3" /> Yangi Buyurtma #{ord.orderNumber}
                        </span>
                        <span className="text-[9px] font-mono">
                          {new Date(ord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-300">
                        {ord.customerName} — {ord.finalTotal.toLocaleString()} UZS
                      </p>
                    </div>
                  ))}

                  {lowStockProducts.length > 0 && (
                    <div
                      onClick={() => {
                        setActiveTab('ostatka');
                        setIsNotificationsOpen(false);
                      }}
                      className="bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl space-y-1 cursor-pointer hover:bg-amber-500/20"
                    >
                      <div className="flex items-center justify-between text-amber-400 font-bold text-[11px]">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Ombor Minimal Qoldig&apos;i
                        </span>
                        <span className="text-[9px] font-mono">{lowStockProducts.length} ta tovar</span>
                      </div>
                      <p className="text-[10px] text-neutral-300">
                        {lowStockProducts[0].nameUz}
                        {lowStockProducts.length > 1 ? ` va yana ${lowStockProducts.length - 1} ta tovar` : ''} kam qoldi.
                      </p>
                    </div>
                  )}

                  {totalNotificationsCount === 0 && (
                    <div className="text-center text-neutral-400 text-[11px] py-6">
                      Hozircha yangi bildirishnomalar yo&apos;q.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Settings Icon */}
          <button
            onClick={() => setIsSettingsModalOpen(true)}
            className="p-1.5 text-neutral-300 hover:text-white rounded hover:bg-neutral-800 transition-colors"
            title="Korxona Sozlamalari"
          >
            <Settings className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-neutral-800 hidden sm:block"></div>

          {/* User Profile Info */}
          <button
            onClick={() => setIsUserProfileOpen(true)}
            className="flex items-center gap-1.5 hover:bg-neutral-800 px-2 py-1 rounded transition-colors"
            title="Administrator Profili"
          >
            <div className="w-6 h-6 rounded-full bg-red-600 text-white font-bold text-[10px] flex items-center justify-center">
              {(adminName || 'A').charAt(0).toUpperCase()}
            </div>
            <span className="text-[11px] font-medium text-white hidden xl:inline">
              {adminName || 'Admin'} ({storeSettings.storeBadge || 'NDGROUP'})
            </span>
          </button>

          {/* Logout Button */}
          <button
            onClick={onLogout}
            className="flex items-center gap-1 bg-neutral-800 hover:bg-red-600 text-neutral-200 hover:text-white border border-neutral-700 font-bold text-[11px] px-2.5 py-1 rounded transition-all"
            title="Admin paneldan chiqish"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Chiqish</span>
          </button>
        </div>
      </header>

      {/* 2. SECONDARY SUB-MODULE BAR */}
      {currentModule.subItems.length > 1 && (
        <div className="bg-[#181B22] text-neutral-300 border-b border-neutral-800 px-4 py-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 text-xs">
          <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider font-mono mr-1">
            {currentModule.label}:
          </span>
          {currentModule.subItems.map((sub) => {
            const SubIcon = sub.icon;
            const isSubActive = activeTab === sub.id;

            return (
              <button
                key={sub.id}
                onClick={() => setActiveTab(sub.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-all whitespace-nowrap shrink-0 ${
                  isSubActive
                    ? 'bg-red-600 text-white font-bold shadow-sm'
                    : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                }`}
              >
                <SubIcon className="w-3 h-3" />
                <span>{sub.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. TOOLBAR BAR */}
      <div className="bg-white border-b border-neutral-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <div className="flex items-center gap-2 text-neutral-700">
          <button
            onClick={() => toggleStarModule(activeTab)}
            className="p-1 rounded hover:bg-neutral-100 transition-colors"
            title={isCurrentStarred ? 'Izbranniydan olib tashlash' : "Izbranniyga qo'shish"}
          >
            <Star
              className={`w-4 h-4 transition-colors ${
                isCurrentStarred ? 'text-amber-500 fill-amber-500' : 'text-neutral-400 hover:text-amber-500'
              }`}
            />
          </button>
          <span className="text-neutral-500 font-medium text-xs">NDGROUP ERP</span>
          <span className="text-neutral-300">|</span>
          <h1 className="text-sm font-bold text-neutral-900">{breadcrumbTitle}</h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('salesdoc')}
            className="bg-[#111318] hover:bg-neutral-800 text-white font-semibold text-xs px-3 py-1.5 rounded-md flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-red-500" />
            <span>SalesDoctor Sinxronlash</span>
          </button>

          {activeTab === 'products' && (
            <button
              onClick={handleUniversalAdd}
              className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-3 py-1.5 rounded-md flex items-center gap-1 shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Qo&apos;shish</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Container */}
      <main className="flex-1 p-2 sm:p-2.5 overflow-y-auto">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* MODAL: STORE SETTINGS */}
      {isSettingsModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-xl w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Settings className="w-4 h-4 text-blue-600" />
                <span>{storeSettings.storeBadge || 'NDGROUP'} — Korxona Sozlamalari</span>
              </h3>
              <button onClick={() => setIsSettingsModalOpen(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="bg-sky-50 border border-sky-100 p-3 rounded-xl space-y-3">
                <h4 className="font-extrabold text-sky-950 text-xs flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-sky-600" />
                  <span>Korxona / Tashkilot Nomi Sozlamalari</span>
                </h4>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="text-slate-700 block mb-1 font-semibold">Korxona Nomi:</label>
                    <input
                      type="text"
                      value={storeNameInput}
                      onChange={(e) => setStoreNameInput(e.target.value)}
                      placeholder="Namdistribution group"
                      className="w-full bg-white p-2.5 rounded-lg border border-slate-300 font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 block mb-1 font-semibold">Qisqartma:</label>
                    <input
                      type="text"
                      value={storeBadgeInput}
                      onChange={(e) => setStoreBadgeInput(e.target.value)}
                      placeholder="NDGROUP"
                      className="w-full bg-white p-2.5 rounded-lg border border-slate-300 font-bold text-slate-900 focus:border-sky-500 focus:outline-none uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-slate-700 block mb-1 font-semibold">Bog&apos;lanish Uchun Telefon Raqami:</label>
                  <input
                    type="text"
                    value={contactPhoneInput}
                    onChange={(e) => setContactPhoneInput(e.target.value)}
                    placeholder="+998 99 362 31 33"
                    className="w-full bg-white p-2.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-slate-700 block mb-1 font-semibold">Korxona Haqida Qisqacha Ma&apos;lumot (Mini App):</label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={companyInfoInput}
                    onChange={(e) => setCompanyInfoInput(e.target.value)}
                    placeholder="Korxona faoliyati va yetkazib berish haqida qisqacha ma'lumot..."
                    className="w-full bg-white p-2.5 rounded-lg border border-slate-300 text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
                <p className="font-bold text-slate-800">Kirish Manzilari:</p>
                <p className="font-mono text-[10px] text-sky-700">
                  Admin panel: {typeof window !== 'undefined' ? `${window.location.origin}/admin` : '/admin'}
                </p>
                <p className="text-[10px] text-slate-500">
                  Admin parollari server tomonidan xavfsiz scrypt xeshi orqali tekshiriladi. Mijoz Mini App esa faqat Telegram ichida ochiladi.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setIsSettingsModalOpen(false)}
                className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
              >
                Yopish
              </button>
              <button
                onClick={async () => {
                  const nextName = storeNameInput.trim() || 'Namdistribution group';
                  const updated = saveStoreSettings({
                    storeName: nextName,
                    storeBadge: storeBadgeInput.trim() || 'NDGROUP',
                  });
                  setStoreSettings(updated);
                  try {
                    await updateSettings({
                      companyName: nextName,
                      companyInfoText: companyInfoInput.trim(),
                      contactPhone: contactPhoneInput.trim(),
                    });
                  } catch (err) {
                    console.error('Failed to sync company settings:', err);
                  }
                  setIsSettingsModalOpen(false);
                  showToast('Korxona sozlamalari saqlandi!');
                }}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-1.5 rounded-lg shadow-xs"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: USER PROFILE */}
      {isUserProfileOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <User className="w-4 h-4 text-indigo-600" />
                <span>Administrator Profili</span>
              </h3>
              <button onClick={() => setIsUserProfileOpen(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-center space-y-2">
              <div className="w-16 h-16 rounded-full bg-white p-0.5 ring-2 ring-red-600 mx-auto shadow-md overflow-hidden">
                <img
                  src="/brand/nd-logo.webp"
                  alt="Namdistribution group"
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{adminName || 'Bosh Administrator'}</h4>
                <p className="text-[11px] text-slate-500">{storeSettings.storeName} · {storeSettings.storeBadge}</p>
                <p className="text-[11px] font-bold italic text-[#C8102E]">Doim yangi. Doim ND Group.</p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-between gap-2">
              <button
                onClick={onLogout}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-1.5 rounded-lg flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Chiqish</span>
              </button>
              <button
                onClick={() => setIsUserProfileOpen(false)}
                className="bg-slate-800 hover:bg-slate-900 text-white font-bold px-4 py-1.5 rounded-lg"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
