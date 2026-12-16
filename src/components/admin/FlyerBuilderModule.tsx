import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Printer,
  Search,
  Check,
  QrCode,
  Sparkles,
  RotateCcw,
  Package,
  Camera,
  ShoppingBag,
  CheckCircle2,
  Phone,
  Layers,
  ZoomIn,
  ZoomOut,
  Eye,
  Smartphone,
  Send,
} from 'lucide-react';
import { Category, PartnerBrand, Product, SystemSettings } from '../../types';
import {
  fetchCategories,
  fetchPartnerBrands,
  fetchProducts,
  fetchSettings,
  fetchTelegramConfig,
} from '../../services/api';
import { getAutoProductImage, getTotalStock } from '../../utils/productUtils';
import { printElementById } from '../../utils/printUtils';

const COMPANY_LOGO_SRC = '/brand/nd-logo.webp';
const MAX_FLYER_PRODUCTS = 20;
const FRONT_PAGE_MAX = 8;

function formatUzs(amount: number): string {
  return `${Math.round(Number(amount) || 0).toLocaleString('uz-UZ').replace(/,/g, ' ')} so'm`;
}

export const FlyerBuilderModule: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [partnerBrands, setPartnerBrands] = useState<PartnerBrand[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [clientQrUrl, setClientQrUrl] = useState<string>('');
  const [clientQrToken, setClientQrToken] = useState<string>('');
  const [telegramBotQrUrl, setTelegramBotQrUrl] = useState<string>('');
  const [botUsername, setBotUsername] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Selection & Flyer Config State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [includeOutOfStock, setIncludeOutOfStock] = useState<boolean>(false);

  const [flyerHeadline, setFlyerHeadline] = useState<string>('Tezkor Ulgurji Katalog va Buyurtma');
  const [flyerSubtitle, setFlyerSubtitle] = useState<string>(
    "Sifatli mahsulotlarni to'g'ridan-to'g'ri ombordan qulay narxlarda buyurtma qiling"
  );
  const [flyerPhone, setFlyerPhone] = useState<string>('');
  const [qrTargetMode, setQrTargetMode] = useState<'webapp' | 'telegram'>('webapp');
  const [showDescriptions, setShowDescriptions] = useState<boolean>(true);

  // Preview Controls
  const [previewSide, setPreviewSide] = useState<'both' | 'front' | 'back'>('both');
  const [previewZoom, setPreviewZoom] = useState<number>(0.72);

  // Generated QR Data URLs
  const [entryQrDataUrl, setEntryQrDataUrl] = useState<string>('');
  const [productQrMap, setProductQrMap] = useState<Record<string, string>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      setIsLoading(true);
      try {
        const [pList, cList, st, brands, tgCfg] = await Promise.all([
          fetchProducts().catch(() => []),
          fetchCategories().catch(() => []),
          fetchSettings().catch(() => null),
          fetchPartnerBrands().catch(() => []),
          fetchTelegramConfig().catch(() => null),
        ]);
        if (!active) return;

        setProducts(pList);
        setCategories(cList);
        setSettings(st);
        setPartnerBrands((brands || []).filter((b) => b.active));
        setFlyerPhone(st?.contactPhone || '+998 90 123 45 67');

        if (tgCfg) {
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          const token = tgCfg.clientQrToken || '';
          setClientQrToken(token);
          setClientQrUrl(tgCfg.clientQrUrl || (token && origin ? `${origin}/?qr=${token}` : origin));
          setTelegramBotQrUrl(tgCfg.telegramBotQrUrl || '');
          setBotUsername(tgCfg.botInfo?.username || '');
        } else if (typeof window !== 'undefined') {
          setClientQrUrl(window.location.origin);
        }

        // Pre-select up to 20 active in-stock products (prioritizing items with photos)
        const hiddenCatIds = new Set((cList || []).filter((c) => c.isHidden).map((c) => c.id));
        const activeInStock = (pList || []).filter(
          (p) => !p.isHidden && !hiddenCatIds.has(p.categoryId) && getTotalStock(p) > 0
        );
        const sortedForDefault = [...activeInStock].sort((a, b) => {
          const aHasImg = getAutoProductImage(a) ? 1 : 0;
          const bHasImg = getAutoProductImage(b) ? 1 : 0;
          return bHasImg - aHasImg;
        });
        setSelectedIds(sortedForDefault.slice(0, MAX_FLYER_PRODUCTS).map((p) => p.id));
      } finally {
        if (active) setIsLoading(false);
      }
    };
    loadAll();
    return () => {
      active = false;
    };
  }, []);

  const entryUrl = useMemo(() => {
    if (qrTargetMode === 'telegram' && telegramBotQrUrl) return telegramBotQrUrl;
    if (clientQrUrl) return clientQrUrl;
    if (typeof window !== 'undefined') return window.location.origin;
    return 'https://ndgroup.onrender.com';
  }, [qrTargetMode, telegramBotQrUrl, clientQrUrl]);

  // Generate Main Entry QR
  useEffect(() => {
    if (!entryUrl) return;
    QRCode.toDataURL(entryUrl, {
      width: 360,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#111318', light: '#FFFFFF' },
    })
      .then(setEntryQrDataUrl)
      .catch(() => setEntryQrDataUrl(''));
  }, [entryUrl]);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const selectedProducts = useMemo(
    () => selectedIds.map((id) => productById.get(id)).filter(Boolean) as Product[],
    [selectedIds, productById]
  );

  // Generate individual Product QR codes encoding deep-link URL (works with phone camera AND in-app scanner)
  useEffect(() => {
    let cancelled = false;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    let baseOrigin = origin;
    try {
      if (clientQrUrl) baseOrigin = new URL(clientQrUrl).origin;
    } catch {
      // keep window origin
    }

    const buildQrPayload = (p: Product) => {
      if (baseOrigin && clientQrToken) {
        return `${baseOrigin}/?qr=${encodeURIComponent(clientQrToken)}&product=${encodeURIComponent(p.id)}`;
      }
      if (baseOrigin) {
        return `${baseOrigin}/?product=${encodeURIComponent(p.id)}`;
      }
      return `NDPROD:${p.sku || p.barcode || p.id}`;
    };

    const generateMissing = async () => {
      const nextEntries: Record<string, string> = {};
      for (const p of selectedProducts) {
        const url = await QRCode.toDataURL(buildQrPayload(p), {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'L',
          color: { dark: '#000000', light: '#FFFFFF' },
        }).catch(() => '');
        if (url) nextEntries[p.id] = url;
      }
      if (!cancelled) {
        setProductQrMap(nextEntries);
      }
    };

    if (selectedProducts.length > 0) {
      generateMissing();
    } else {
      setProductQrMap({});
    }

    return () => {
      cancelled = true;
    };
  }, [selectedProducts, clientQrToken, clientQrUrl]);

  const hiddenCategoryIds = useMemo(
    () => new Set(categories.filter((c) => c.isHidden).map((c) => c.id)),
    [categories]
  );

  const selectorProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!includeOutOfStock && (p.isHidden || hiddenCategoryIds.has(p.categoryId) || getTotalStock(p) <= 0)) {
        return false;
      }
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.nameUz.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.brand && p.brand.toLowerCase().includes(q))
      );
    });
  }, [products, includeOutOfStock, hiddenCategoryIds, selectedCategory, searchQuery]);

  const handleToggleProduct = (productId: string) => {
    setNotice(null);
    setSelectedIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= MAX_FLYER_PRODUCTS) {
        setNotice(`Bir A4 oldi-orqa flayer uchun maksimum ${MAX_FLYER_PRODUCTS} ta mahsulot tanlanadi.`);
        return prev;
      }
      return [...prev, productId];
    });
  };

  const handleAutoSelect20 = () => {
    setNotice(null);
    const pool = selectorProducts.length > 0 ? selectorProducts : products;
    const sorted = [...pool].sort((a, b) => {
      const aImg = getAutoProductImage(a) ? 1 : 0;
      const bImg = getAutoProductImage(b) ? 1 : 0;
      return bImg - aImg;
    });
    setSelectedIds(sorted.slice(0, MAX_FLYER_PRODUCTS).map((p) => p.id));
  };

  const handleClearSelection = () => {
    setNotice(null);
    setSelectedIds([]);
  };

  const handlePrintFlyer = () => {
    if (selectedProducts.length === 0) {
      setNotice('Chop etishdan oldin kamida 1 ta mahsulot tanlang.');
      return;
    }
    printElementById('ndgroup-flyer-print-root', 'NDGROUP_A4_Flayer', {
      pageSize: 'A4 portrait',
      pageMargin: '5mm',
      bodyPadding: '0',
    });
  };

  const frontProducts = selectedProducts.slice(0, FRONT_PAGE_MAX);
  const backProducts = selectedProducts.slice(FRONT_PAGE_MAX, MAX_FLYER_PRODUCTS);
  const companyName = settings?.companyName || 'Namdistribution group';

  const renderFlyerProductCard = (p: Product, compact = false) => {
    const imgSrc = getAutoProductImage(p);
    const qrSrc = productQrMap[p.id] || '';
    const activePrice = p.discountPrice && p.discountPrice > 0 ? p.discountPrice : p.price;
    const hasDiscount = Boolean(p.discountPrice && p.discountPrice > 0 && p.discountPrice < p.price);
    const infoLine = [p.brand, p.description || p.sku].filter(Boolean).join(' · ');

    return (
      <div
        key={p.id}
        className="bg-white border border-neutral-200 rounded-xl flex flex-col justify-between overflow-hidden"
        style={{ height: compact ? '69mm' : '74mm', padding: '2.2mm' }}
      >
        {/* Product Image */}
        <div
          className="bg-[#F8F9FB] rounded-lg flex items-center justify-center overflow-hidden border border-neutral-100 shrink-0"
          style={{ height: compact ? '25mm' : '27mm' }}
        >
          {!failedImages[p.id] && imgSrc ? (
            <img
              src={imgSrc}
              alt={p.nameUz}
              referrerPolicy="no-referrer"
              onError={() => setFailedImages((prev) => ({ ...prev, [p.id]: true }))}
              className="w-full h-full object-contain p-1"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-neutral-300">
              <Package className="w-7 h-7" />
            </div>
          )}
        </div>

        {/* Name & Info */}
        <div className="mt-1.5 flex-1 min-h-0">
          <div className="text-[10px] font-extrabold text-neutral-900 leading-tight line-clamp-2">
            {p.nameUz}
          </div>
          {showDescriptions && infoLine && (
            <div className="text-[8px] text-neutral-500 leading-snug line-clamp-2 mt-0.5">{infoLine}</div>
          )}
        </div>

        {/* Price + Individual Scannable QR */}
        <div className="mt-1 pt-1.5 border-t border-neutral-100 flex items-end justify-between gap-1.5 shrink-0">
          <div className="min-w-0 flex-1">
            {hasDiscount && (
              <div className="text-[8px] text-neutral-400 line-through font-mono tabular-nums leading-none mb-0.5">
                {formatUzs(p.price)}
              </div>
            )}
            <div className="text-[11px] font-black text-red-600 font-mono tabular-nums leading-tight">
              {formatUzs(activePrice)}
            </div>
            <div className="text-[8px] text-neutral-500 font-semibold mt-0.5">
              1 {p.unit || 'dona'} · Skanerlang →
            </div>
          </div>

          <div className="bg-white border border-neutral-200 rounded-md p-0.5 shrink-0 text-center">
            {qrSrc ? (
              <img src={qrSrc} alt={`${p.nameUz} QR`} className="w-[14.5mm] h-[14.5mm] block" />
            ) : (
              <div className="w-[14.5mm] h-[14.5mm] flex items-center justify-center text-[7px] text-neutral-400">
                QR
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Top Studio Action Bar */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-extrabold text-neutral-900 flex items-center gap-2">
            <QrCode className="w-5 h-5 text-red-600" />
            <span>A4 Oldi-Orqa Flayer Konstruktori</span>
          </h2>
          <p className="text-xs text-neutral-500">
            20 tagacha mahsulotni tanlang — tizim avtomatik korxona logotipi, kirish QR kodi, buyurtma qo&apos;llanmasi va har bir tovar QR kodi bilan 2 betli A4 flayer tayyorlaydi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg border border-neutral-200">
            <button
              type="button"
              onClick={() => setPreviewSide('both')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                previewSide === 'both' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Oldi va Orqa (2 bet)
            </button>
            <button
              type="button"
              onClick={() => setPreviewSide('front')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                previewSide === 'front' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              1-bet (Oldi)
            </button>
            <button
              type="button"
              onClick={() => setPreviewSide('back')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                previewSide === 'back' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              2-bet (Orqa)
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrintFlyer}
            disabled={selectedProducts.length === 0}
            className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-xs px-4 py-2 rounded-lg flex items-center gap-2 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>A4 Chop Etish / PDF Saqlash</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-amber-700 underline text-xs ml-3">
            Yopish
          </button>
        </div>
      )}

      {/* Main Split Workspace: Left Selector (380px) + Right Live A4 Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* LEFT PANEL: Product Picker & Flyer Settings */}
        <div className="xl:col-span-4 space-y-3">
          {/* Flyer Text & QR Config */}
          <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
              <h3 className="text-xs font-extrabold text-neutral-900">Flayer Sozlamalari</h3>
              <span className="text-[11px] font-mono text-neutral-500 tabular-nums">A4 · 210×297 mm</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Asosiy Sarlavha</label>
                <input
                  type="text"
                  value={flyerHeadline}
                  onChange={(e) => setFlyerHeadline(e.target.value)}
                  className="w-full bg-neutral-50 border border-neutral-300 rounded-lg px-3 py-2 text-xs font-bold text-neutral-900 focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Qisqa Izoh</label>
                <input
                  type="text"
                  value={flyerSubtitle}
                  onChange={(e) => setFlyerSubtitle(e.target.value)}
                  className="w-full bg-neutral-50 border border-neutral-300 rounded-lg px-3 py-2 text-xs text-neutral-800 focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Aloqa Telefoni</label>
                  <input
                    type="text"
                    value={flyerPhone}
                    onChange={(e) => setFlyerPhone(e.target.value)}
                    className="w-full bg-neutral-50 border border-neutral-300 rounded-lg px-2.5 py-2 text-xs font-mono font-bold text-neutral-900 focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Asosiy Kirish QR</label>
                  <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg border border-neutral-200">
                    <button
                      type="button"
                      onClick={() => setQrTargetMode('webapp')}
                      className={`flex-1 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                        qrTargetMode === 'webapp' ? 'bg-[#111318] text-white' : 'text-neutral-600'
                      }`}
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>Web</span>
                    </button>
                    <button
                      type="button"
                      disabled={!telegramBotQrUrl}
                      onClick={() => setQrTargetMode('telegram')}
                      className={`flex-1 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer ${
                        qrTargetMode === 'telegram' ? 'bg-sky-600 text-white' : 'text-neutral-600'
                      }`}
                    >
                      <Send className="w-3 h-3" />
                      <span>Bot</span>
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer select-none text-[11px] font-semibold text-neutral-700">
                <input
                  type="checkbox"
                  checked={showDescriptions}
                  onChange={(e) => setShowDescriptions(e.target.checked)}
                  className="rounded border-neutral-300 text-red-600 focus:ring-red-500"
                />
                <span>Kartochkalarda brend va mahsulot ma&apos;lumotini ko&apos;rsatish</span>
              </label>
            </div>
          </div>

          {/* Product Picker */}
          <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold text-neutral-900">Mahsulotlarni Tanlash</h3>
                <p className="text-[11px] text-neutral-500 font-mono tabular-nums">
                  Tanlandi: <strong className="text-red-600">{selectedIds.length}</strong> / {MAX_FLYER_PRODUCTS} ta
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAutoSelect20}
                  className="bg-neutral-900 hover:bg-neutral-800 text-white font-semibold px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-red-400" />
                  <span>20 ta tanlash</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-semibold px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Tozalash</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Nomi, SKU, brend yoki shtrix-kod..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-neutral-50 border border-neutral-300 rounded-lg pl-8 pr-3 py-2 text-xs text-neutral-900 focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="flex-1 bg-neutral-50 border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-800 focus:outline-none focus:border-red-600"
                >
                  <option value="all">Barcha kategoriyalar</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.nameUz}
                    </option>
                  ))}
                </select>

                <label className="flex items-center gap-1.5 text-[11px] text-neutral-600 whitespace-nowrap cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeOutOfStock}
                    onChange={(e) => setIncludeOutOfStock(e.target.checked)}
                    className="rounded border-neutral-300 text-red-600"
                  />
                  <span>Qoldiq 0 ham</span>
                </label>
              </div>
            </div>

            <div className="max-h-[430px] overflow-y-auto divide-y divide-neutral-100 border border-neutral-200 rounded-lg">
              {isLoading ? (
                <div className="p-6 text-center text-xs text-neutral-500">Katalog yuklanmoqda...</div>
              ) : selectorProducts.length === 0 ? (
                <div className="p-6 text-center text-xs text-neutral-500">Mos mahsulot topilmadi.</div>
              ) : (
                selectorProducts.map((p) => {
                  const selectedIndex = selectedIds.indexOf(p.id);
                  const isSelected = selectedIndex !== -1;
                  const pageTag =
                    selectedIndex >= 0
                      ? selectedIndex < FRONT_PAGE_MAX
                        ? `1-bet · #${selectedIndex + 1}`
                        : `2-bet · #${selectedIndex + 1}`
                      : null;
                  const imgSrc = getAutoProductImage(p);

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleToggleProduct(p.id)}
                      className={`w-full text-left px-3 py-2 flex items-center gap-2.5 transition-colors cursor-pointer ${
                        isSelected ? 'bg-red-50/70 hover:bg-red-50' : 'hover:bg-neutral-50'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-red-600 border-red-600 text-white'
                            : 'bg-white border-neutral-300 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </div>

                      <div className="w-9 h-9 rounded-md bg-neutral-100 border border-neutral-200 flex items-center justify-center overflow-hidden shrink-0">
                        {!failedImages[p.id] && imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={p.nameUz}
                            referrerPolicy="no-referrer"
                            onError={() => setFailedImages((prev) => ({ ...prev, [p.id]: true }))}
                            className="w-full h-full object-contain p-0.5"
                          />
                        ) : (
                          <Package className="w-4 h-4 text-neutral-400" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-neutral-900 truncate">{p.nameUz}</div>
                        <div className="text-[11px] text-neutral-500 flex items-center gap-1.5 font-mono tabular-nums">
                          <span>{formatUzs(p.discountPrice || p.price)}</span>
                          <span>·</span>
                          <span>Qoldiq: {getTotalStock(p)}</span>
                        </div>
                      </div>

                      {pageTag && (
                        <span className="text-[10px] font-mono font-bold text-red-700 shrink-0 tabular-nums">
                          {pageTag}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Live A4 Duplex Preview */}
        <div className="xl:col-span-8 bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
          {/* Preview Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-100">
            <div className="flex items-center gap-2 text-xs text-neutral-700 font-bold">
              <Eye className="w-4 h-4 text-red-600" />
              <span>A4 Chop Etish Ko&apos;rinishi</span>
              <span className="text-neutral-300">·</span>
              <span className="text-neutral-500 font-mono font-normal tabular-nums">
                1-bet: {frontProducts.length} ta · 2-bet: {backProducts.length} ta
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
                className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                title="Kichraytirish"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono font-bold text-neutral-700 w-12 text-center tabular-nums">
                {Math.round(previewZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.min(1, Number((z + 0.1).toFixed(2))))}
                className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                title="Kattalashtirish"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          {selectedProducts.length === 0 ? (
            <div className="py-24 text-center space-y-3 bg-neutral-50 rounded-xl border border-dashed border-neutral-300">
              <Layers className="w-10 h-10 text-neutral-400 mx-auto" />
              <div className="text-sm font-bold text-neutral-800">Flayer uchun mahsulot tanlanmagan</div>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                Chap tarafdagi ro&apos;yxatdan 20 tagacha mahsulotni belgilang yoki &quot;20 ta tanlash&quot; tugmasini bosing.
              </p>
              <button
                type="button"
                onClick={handleAutoSelect20}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-4 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>20 ta faol mahsulotni tanlash</span>
              </button>
            </div>
          ) : (
            <div className="bg-[#E9ECEF] rounded-xl p-4 overflow-auto max-h-[820px]">
              {/* Outer screen scale wrapper (NOT included in printElementById clone!) */}
              <div
                className="mx-auto flex flex-col items-center"
                style={{
                  width: `calc(200mm * ${previewZoom})`,
                }}
              >
                <div
                  style={{
                    transform: `scale(${previewZoom})`,
                    transformOrigin: 'top center',
                    marginBottom: `calc((284mm * (${previewZoom} - 1)) * ${
                      previewSide === 'both' ? 2 : 1
                    })`,
                  }}
                >
                  {/* ACTUAL PRINTABLE ROOT (1:1 A4 Duplex) */}
                  <div id="ndgroup-flyer-print-root" className="space-y-6">
                    {/* ================== PAGE 1: FRONT (OLDI TOMONI) ================== */}
                    {previewSide !== 'back' && (
                      <section
                        className={`flyer-a4-page bg-white text-neutral-900 shadow-2xl flex flex-col justify-between overflow-hidden border border-neutral-200 ${
                          previewSide === 'both' && backProducts.length > 0 ? 'flyer-page-break' : ''
                        }`}
                        style={{ width: '200mm', height: '284mm', padding: '5mm' }}
                      >
                        {/* 1. HERO HEADER: Company Logo + Brand + Main App Entry QR */}
                        <div className="bg-[#111318] text-white rounded-2xl p-4 flex items-center justify-between gap-4 border-b-4 border-red-600 shrink-0">
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="w-[20mm] h-[20mm] rounded-full bg-white p-0.5 ring-2 ring-red-600 shrink-0 overflow-hidden shadow-lg">
                              <img
                                src={COMPANY_LOGO_SRC}
                                alt={companyName}
                                className="w-full h-full object-cover rounded-full"
                              />
                            </div>

                            <div className="min-w-0 space-y-1">
                              <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-red-400">
                                {companyName} · NDGROUP
                              </div>
                              <div className="text-[11px] font-bold italic text-neutral-200">Doim yangi. Doim ND Group.</div>
                              <h1 className="text-[20px] font-black tracking-tight leading-tight text-white">
                                {flyerHeadline}
                              </h1>
                              <p className="text-[10px] text-neutral-300 leading-snug max-w-[102mm]">
                                {flyerSubtitle}
                              </p>
                              <div className="flex items-center gap-3 pt-0.5 text-[10px] font-mono font-bold text-white">
                                <span className="flex items-center gap-1">
                                  <Phone className="w-3 h-3 text-red-400" />
                                  {flyerPhone || '+998 90 123 45 67'}
                                </span>
                                {botUsername && (
                                  <>
                                    <span className="text-neutral-600">·</span>
                                    <span className="text-neutral-300">@{botUsername}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Main App Entry QR Code */}
                          <div className="bg-white text-neutral-900 rounded-xl p-2 text-center shrink-0 border-2 border-red-600 shadow-lg w-[38mm]">
                            <div className="text-[8.5px] font-black uppercase text-red-600 tracking-wide mb-1">
                              DASTURGA KIRISH
                            </div>
                            <div className="bg-white rounded-lg flex items-center justify-center">
                              {entryQrDataUrl ? (
                                <img
                                  src={entryQrDataUrl}
                                  alt="Dasturga kirish QR kodi"
                                  className="w-[27mm] h-[27mm] mx-auto block"
                                />
                              ) : (
                                <div className="w-[27mm] h-[27mm] flex items-center justify-center text-[9px] text-neutral-400">
                                  QR
                                </div>
                              )}
                            </div>
                            <div className="text-[8px] font-bold text-neutral-700 leading-tight mt-1">
                              Kamerani qarating — katalog ochiladi
                            </div>
                          </div>
                        </div>

                        {/* 2. ULTRA-SIMPLE 4-STEP ORDERING GUIDE */}
                        <div className="bg-[#F8F9FB] border border-neutral-200 rounded-xl px-3.5 py-2.5 my-2.5 shrink-0">
                          <div className="flex items-center justify-between mb-2">
                            <h2 className="text-[11px] font-black text-neutral-900 uppercase tracking-wide">
                              QR kod orqali qanday buyurtma beriladi? (4 ta oddiy qadam)
                            </h2>
                            <span className="text-[9px] font-semibold text-red-600">
                              Har qanday telefondan oson ishlaydi
                            </span>
                          </div>

                          <div className="grid grid-cols-4 gap-2">
                            <div className="bg-white border border-neutral-200 rounded-lg p-2 space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black font-mono text-red-600">01</span>
                                <Camera className="w-3.5 h-3.5 text-neutral-700" />
                              </div>
                              <div className="text-[9.5px] font-extrabold text-neutral-900 leading-tight">
                                Kamerani yoqing
                              </div>
                              <p className="text-[8px] text-neutral-600 leading-snug">
                                Telefon kamerasini tepadagi katta QR kodga qarating va chiqqan havolani bosing — dastur ochiladi.
                              </p>
                            </div>

                            <div className="bg-white border border-neutral-200 rounded-lg p-2 space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black font-mono text-red-600">02</span>
                                <QrCode className="w-3.5 h-3.5 text-neutral-700" />
                              </div>
                              <div className="text-[9.5px] font-extrabold text-neutral-900 leading-tight">
                                Tovar QR ni skanerlang
                              </div>
                              <p className="text-[8px] text-neutral-600 leading-snug">
                                O&apos;zingizga yoqqan mahsulot yonidagi kichik QR kodni kamera yoki dasturdagi Skaner bilan o&apos;qing.
                              </p>
                            </div>

                            <div className="bg-white border border-neutral-200 rounded-lg p-2 space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black font-mono text-red-600">03</span>
                                <ShoppingBag className="w-3.5 h-3.5 text-neutral-700" />
                              </div>
                              <div className="text-[9.5px] font-extrabold text-neutral-900 leading-tight">
                                Savatchaga qo&apos;shing
                              </div>
                              <p className="text-[8px] text-neutral-600 leading-snug">
                                Ochilgan mahsulotda kerakli sonini tanlab &quot;Savatchaga qo&apos;shish&quot; tugmasini bosing.
                              </p>
                            </div>

                            <div className="bg-white border border-neutral-200 rounded-lg p-2 space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black font-mono text-red-600">04</span>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              </div>
                              <div className="text-[9.5px] font-extrabold text-neutral-900 leading-tight">
                                Buyurtma bering
                              </div>
                              <p className="text-[8px] text-neutral-600 leading-snug">
                                Savatchaga o&apos;ting, telefon va do&apos;kon manzilingizni kiriting hamda &quot;Buyurtma berish&quot; ni bosing!
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* 3. FRONT PAGE PRODUCT GRID (8 items: 4 cols x 2 rows) */}
                        <div className="flex-1 min-h-0 flex flex-col justify-start">
                          <div className="flex items-center justify-between mb-1.5">
                            <div className="text-[10px] font-black uppercase tracking-wide text-neutral-900">
                              Tanlangan Mahsulotlar · 1-bet (Old tomoni)
                            </div>
                            <div className="text-[9px] text-neutral-500 font-semibold">
                              Har bir mahsulot QR kodini skanerlab darhol narx ko&apos;ring va zakaz bering
                            </div>
                          </div>

                          <div className="grid grid-cols-4 gap-2.5">
                            {frontProducts.map((p) => renderFlyerProductCard(p, false))}
                          </div>
                        </div>

                        {/* 4. FRONT FOOTER */}
                        <div className="pt-2 mt-1 border-t border-neutral-200 flex items-center justify-between text-[9px] text-neutral-500 shrink-0">
                          <span className="font-bold text-neutral-800">
                            {companyName} · Rasmiy Buyurtma Flayeri
                          </span>
                          <span>
                            {backProducts.length > 0
                              ? `Davomi varaqning orqa tomonida (+${backProducts.length} ta mahsulot) ↻`
                              : `Murojaat uchun: ${flyerPhone || '+998 90 123 45 67'}`}
                          </span>
                        </div>
                      </section>
                    )}

                    {/* ================== PAGE 2: BACK (ORQA TOMONI) ================== */}
                    {previewSide !== 'front' && (
                      <section
                        className="flyer-a4-page bg-white text-neutral-900 shadow-2xl flex flex-col justify-between overflow-hidden border border-neutral-200"
                        style={{ width: '200mm', height: '284mm', padding: '5mm' }}
                      >
                        {/* 1. COMPACT BACK PAGE HEADER */}
                        <div className="bg-[#111318] text-white rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 border-b-4 border-red-600 shrink-0">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={COMPANY_LOGO_SRC}
                              alt={companyName}
                              className="w-10 h-10 rounded-full object-cover bg-white ring-1 ring-red-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[9px] font-mono font-bold uppercase tracking-widest text-red-400">
                                {companyName} · 2-BET (ORQA TOMONI)
                              </div>
                              <div className="text-sm font-black text-white truncate">
                                Asosiy Mahsulotlar Katalogi va Tezkor QR Buyurtma
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right hidden sm:block">
                              <div className="text-[9px] font-bold text-white">Katalogga kirish:</div>
                              <div className="text-[8px] text-neutral-300">Kamerani QR kodga qarating</div>
                            </div>
                            <div className="bg-white p-1 rounded-lg border border-red-600">
                              {entryQrDataUrl ? (
                                <img
                                  src={entryQrDataUrl}
                                  alt="Dasturga kirish QR"
                                  className="w-[14mm] h-[14mm] block"
                                />
                              ) : (
                                <div className="w-[14mm] h-[14mm]" />
                              )}
                            </div>
                          </div>
                        </div>

                        {/* 2. BACK PAGE PRODUCT GRID (Up to 12 items: 4 cols x 3 rows) */}
                        <div className="flex-1 min-h-0 py-2.5">
                          {backProducts.length > 0 ? (
                            <div className="grid grid-cols-4 gap-2.5">
                              {backProducts.map((p) => renderFlyerProductCard(p, true))}
                            </div>
                          ) : (
                            <div className="h-full border border-dashed border-neutral-300 rounded-xl flex flex-col items-center justify-center text-center p-6 space-y-2 bg-neutral-50">
                              <QrCode className="w-10 h-10 text-neutral-400" />
                              <div className="text-xs font-bold text-neutral-800">
                                2-betni to&apos;ldirish uchun chapdan 9 dan 20 tagacha mahsulot tanlang
                              </div>
                              <p className="text-[11px] text-neutral-500 max-w-sm">
                                Dastlabki 8 ta mahsulot 1-betda (Old tomoni), 9–20-mahsulotlar esa 2-betda (Orqa tomoni) joylashadi.
                              </p>
                            </div>
                          )}
                        </div>

                        {/* 3. BACK FOOTER: Partner Brands + Easy Help Reminder */}
                        <div className="bg-[#F8F9FB] border border-neutral-200 rounded-xl px-3.5 py-2 flex items-center justify-between gap-3 shrink-0">
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-[9.5px] font-black text-neutral-900">
                              Qanday buyurtma beraman? — Istalgan mahsulot QR kodiga telefon kamerasini qarating!
                            </div>
                            <div className="text-[8.5px] text-neutral-600">
                              Yordam va ulgurji buyurtmalar uchun: <strong className="text-neutral-900 font-mono">{flyerPhone || '+998 90 123 45 67'}</strong>
                              {botUsername ? ` · Telegram: @${botUsername}` : ''}
                            </div>
                          </div>

                          {partnerBrands.length > 0 && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {partnerBrands.slice(0, 5).map((pb) => (
                                <div
                                  key={pb.id}
                                  className="h-7 px-1.5 bg-white border border-neutral-200 rounded flex items-center justify-center"
                                  title={pb.name}
                                >
                                  <img
                                    src={pb.logoUrl}
                                    alt={pb.name}
                                    referrerPolicy="no-referrer"
                                    className="h-5 w-auto max-w-[14mm] object-contain"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </section>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
