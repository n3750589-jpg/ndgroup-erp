import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { exportToExcel } from '../../utils/excelUtils';
import { NakladnoyModal } from '../admin/NakladnoyModal';
import {
  Search,
  ShoppingBag,
  MapPin,
  X,
  Plus,
  Minus,
  CheckCircle2,
  Clock,
  ArrowLeft,
  ArrowRight,
  Gift,
  RefreshCw,
  PhoneCall,
  Download,
  Home,
  Trash2,
  Package,
  FileText,
  Smartphone,
  User,
  AlertTriangle,
  Info,
  Bot,
  Send,
  Building2,
  Film,
  QrCode,
  Copy,
  ExternalLink,
} from 'lucide-react';
import {
  Product,
  Category,
  Branch,
  Order,
  PaymentMethod,
  SystemSettings,
  Promotion,
  PartnerBrand,
  QtyDiscountRule,
  QtyDiscountApplied,
  QtyDiscountPending,
  calcQtyDiscounts,
  qtyRuleMatches,
  isQtyRuleActive,
  formatQtyThreshold,
  formatQtyRuleHeadline,
  formatUzs,
  getQtyRuleType,
} from '../../types';
import { getStoreSettings, subscribeStoreSettings, StoreSettings } from '../../utils/storeSettings';
import {
  getAutoProductImage,
  isProductInStock,
  getTotalStock,
  extractSearchTermFromQr,
  findProductByScannedCode,
} from '../../utils/productUtils';
import { GuideVideoModal } from './GuideVideoModal';
import { QrScannerModal } from '../common/QrScannerModal';
import {
  TopDiscountsSection,
  CategoryDiscountBanner,
  CartAppliedDiscountBanner,
  CartPendingDiscountBanner,
  CatalogPendingToast,
  AllDiscountsSheet,
} from './DiscountSections';
import {
  fetchProducts,
  fetchCategories,
  fetchBranches,
  createOrder,
  fetchOrders,
  fetchSettings,
  fetchPromotions,
  fetchPartnerBrands,
  fetchQtyDiscounts,
  askClientAiConsultant,
  fetchClientSavedProfile,
} from '../../services/api';

function normalizePhoneForTel(raw?: string | null): string {
  const first = String(raw || '').split(/[,;/\n]+/)[0] || '';
  const cleaned = first.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : '';
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 9) return `+998${digits}`;
  if (digits.length === 12 && digits.startsWith('998')) return `+${digits}`;
  if (digits.length >= 7 && digits.length <= 15) return `+${digits}`;
  return '';
}

function formatPhoneDisplay(raw?: string | null): string {
  const tel = normalizePhoneForTel(raw);
  if (!tel) return String(raw || '').trim();
  const uz = tel.match(/^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/);
  if (uz) return `+998 ${uz[1]} ${uz[2]} ${uz[3]} ${uz[4]}`;
  return tel;
}

let pendingDialFallbackTimer: number | null = null;
function clearPendingDialFallbackTimer() {
  if (pendingDialFallbackTimer !== null) {
    window.clearTimeout(pendingDialFallbackTimer);
    pendingDialFallbackTimer = null;
  }
}

interface TelegramAppProps {
  initialTab?: string;
  initialGuideOpen?: boolean;
}

type TabType = 'catalog' | 'cart' | 'ai' | 'orders' | 'order_success' | 'profile';

interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  recommendedProducts?: Product[];
  isError?: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const TelegramApp: React.FC<TelegramAppProps> = ({ initialTab, initialGuideOpen }) => {
  const prefersReducedMotion = useReducedMotion();
  // Qo'ng'iroq oynasi: Telegram ichida tel: havolasi har doim ham ishlamaydi — raqam, nusxa va Telegram yozish varianti
  const [callSheet, setCallSheet] = useState<{ phone: string; title: string; telegram?: string } | null>(null);
  const [callCopied, setCallCopied] = useState(false);
  const [showSplash, setShowSplash] = useState<boolean>(!initialGuideOpen);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState<boolean>(Boolean(initialGuideOpen));
  const [hasGuideVideo, setHasGuideVideo] = useState<boolean>(false);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() => getStoreSettings());

  useEffect(() => {
    const handleSettingsUpdate = () => setStoreSettings(getStoreSettings());
    const unsubscribe = subscribeStoreSettings(handleSettingsUpdate);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, prefersReducedMotion ? 250 : 1550);
    return () => clearTimeout(timer);
  }, [prefersReducedMotion]);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isQrScannerOpen, setIsQrScannerOpen] = useState<boolean>(false);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [cart, setCart] = useState<Array<{ product: Product; quantity: number; selectedSize?: string; selectedColor?: string }>>([]);
  const [selectedProductModal, setSelectedProductModal] = useState<Product | null>(null);
  const [modalSize, setModalSize] = useState<string>('');
  const [modalColor, setModalColor] = useState<string>('');

  const [activeTab, setActiveTab] = useState<TabType>(
    initialTab === 'cart' || initialTab === 'orders' || initialTab === 'profile' || initialTab === 'ai'
      ? initialTab
      : 'catalog'
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [aiInput, setAiInput] = useState<string>('');
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);

  const [selectedTelegramNakladnoyOrder, setSelectedTelegramNakladnoyOrder] = useState<Order | null>(null);

  // Checkout Details
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [customerName, setCustomerName] = useState<string>(() => localStorage.getItem('tg_user_name') || 'Hamkor Mijoz');
  const [customerPhone, setCustomerPhone] = useState<string>(() => localStorage.getItem('tg_user_phone') || '');
  const [deliveryAddress, setDeliveryAddress] = useState<string>(() => localStorage.getItem('tg_user_address') || '');
  const [orderComment, setOrderComment] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [qtyRules, setQtyRules] = useState<QtyDiscountRule[]>([]);
  const [partnerBrands, setPartnerBrands] = useState<PartnerBrand[]>([]);
  const [selectedDiscountRuleId, setSelectedDiscountRuleId] = useState<string | null>(null);
  const [isAllDiscountsOpen, setIsAllDiscountsOpen] = useState<boolean>(false);
  const [dismissedPendingKey, setDismissedPendingKey] = useState<string>('');

  // System Settings & GPS Location State (strictly real GPS, never faked)
  const [systemSettings, setSystemSettings] = useState<SystemSettings>({
    minOrderAmountClient: 50000,
    minOrderAmountAgent: 100000,
    isGeolocationRequiredForClient: true,
    companyName: 'Namdistribution group',
    companyInfoText:
      "Namangan va vodiy bo'ylab ulgurji savdo hamda tezkor distributsiya xizmati. Sifatli mahsulotlarni to'g'ridan-to'g'ri ombordan qulay narxlarda yetkazib beramiz.",
    contactPhone: '+998 99 362 31 33',
  });
  const [gpsLocation, setGpsLocation] = useState<{ lat: number; lng: number } | null>(() => {
    try {
      const saved = localStorage.getItem('tg_user_gps');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Number.isFinite(Number(parsed?.lat)) && Number.isFinite(Number(parsed?.lng))) {
          return { lat: Number(parsed.lat), lng: Number(parsed.lng) };
        }
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [isGettingGps, setIsGettingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [manualLocationLink, setManualLocationLink] = useState('');
  const gpsWatchIdRef = useRef<number | null>(null);
  const gpsTimeoutGuardRef = useRef<number | null>(null);
  const gpsAttemptIdRef = useRef<number>(0);
  const deepLinkedProductHandledRef = useRef<boolean>(false);

  const clearGpsWatchers = () => {
    if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      } catch {
        // ignore
      }
      gpsWatchIdRef.current = null;
    }
    if (gpsTimeoutGuardRef.current !== null) {
      window.clearTimeout(gpsTimeoutGuardRef.current);
      gpsTimeoutGuardRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearGpsWatchers();
  }, []);

  const parseMapLocationInput = (rawInput: string): { lat: number; lng: number } | null => {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return null;
    let decoded = trimmed;
    try {
      decoded = decodeURIComponent(trimmed);
    } catch {
      // keep raw
    }

    const isValidPair = (lat: number, lng: number) =>
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180 &&
      !(lat === 0 && lng === 0);

    // Yandex Maps uses lon,lat order in ll= / pt= / whatshere[point]=
    const isYandex = /yandex\./i.test(decoded);
    if (isYandex) {
      const yMatch = decoded.match(/(?:ll|pt|whatshere\[point\])=(-?\d{1,3}\.\d+)[,\s]+(-?\d{1,3}\.\d+)/i);
      if (yMatch) {
        const lng = Number(yMatch[1]);
        const lat = Number(yMatch[2]);
        if (isValidPair(lat, lng)) return { lat, lng };
      }
    }

    // Google Maps @lat,lng or Apple/Google ?ll=lat,lng / ?q=lat,lng / ?sll=lat,lng or direct "lat, lng"
    const coordMatch = decoded.match(/(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})/);
    if (coordMatch) {
      let lat = Number(coordMatch[1]);
      let lng = Number(coordMatch[2]);
      // In Central Asia / Uzbekistan, lat ~37-46 and lng ~56-73; auto-correct if pasted swapped
      if (lat > 50 && lng >= 20 && lng <= 50) {
        [lat, lng] = [lng, lat];
      }
      if (isValidPair(lat, lng)) return { lat, lng };
    }
    return null;
  };

  const applyDetectedCoordinates = (rawLat: number, rawLng: number) => {
    clearGpsWatchers();
    const lat = Number(rawLat.toFixed(6));
    const lng = Number(rawLng.toFixed(6));
    const coords = { lat, lng };
    setGpsLocation(coords);
    try {
      localStorage.setItem('tg_user_gps', JSON.stringify(coords));
    } catch {
      // ignore
    }
    if (!deliveryAddress.trim()) {
      const coordText = `GPS: ${lat}, ${lng}`;
      setDeliveryAddress(coordText);
      localStorage.setItem('tg_user_address', coordText);
    }
    setGpsNotice(null);
    setManualLocationLink('');
    setIsGettingGps(false);
  };

  const handleApplyManualLocationLink = () => {
    const parsed = parseMapLocationInput(manualLocationLink);
    if (!parsed) {
      setGpsNotice(
        "Manzil havolasi yoki koordinata noto'g'ri. Masalan: 41.0012, 71.6725 yoki Google/Apple/Yandex Maps havolasini joylang."
      );
      return;
    }
    applyDetectedCoordinates(parsed.lat, parsed.lng);
  };

  const handleGetGpsLocation = () => {
    const attemptId = ++gpsAttemptIdRef.current;
    clearGpsWatchers();
    setGpsNotice(null);
    setIsGettingGps(true);

    const isIosDevice =
      typeof navigator !== 'undefined' &&
      (/iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
        (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1));

    const formatGeoErrorMessage = (errCode?: number) => {
      if (errCode === 1) {
        if (isIosDevice) {
          return "iPhone'da joylashuvga ruxsat berilmagan. Safari satridagi 'aA' -> Veb-sayt sozlamalari -> Joylashuv -> 'Ruxsat berish' ni tanlang (yoki Sozlamalar -> Maxfiylik -> Joylashuv xizmatlari -> Safari). Pastdagi maydonga xarita havolasini ham joylashingiz mumkin.";
        }
        return "GPS ruxsati berilmadi. Brauzer/Telegram sozlamalaridan joylashuvga ruxsat bering yoki pastga xarita havolasini joylang.";
      }
      if (errCode === 3) {
        return "GPS signalini aniqlash vaqti tugadi. Ochiqroq joyda urinib ko'ring yoki pastga xarita havolasini joylang.";
      }
      return "GPS joylashuvni aniqlab bo'lmadi. Xarita havolasini joylashingiz yoki bot chatidan '📍 Joylashuvni yuborish' orqali yuborishingiz mumkin.";
    };

    const tryNavigatorGeolocation = () => {
      if (attemptId !== gpsAttemptIdRef.current) return;

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setGpsNotice("Brauzerda GPS faqat HTTPS (xavfsiz ulanish) orqali ishlaydi. Xarita havolasini joylang.");
        setIsGettingGps(false);
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsNotice(
          "Qurilmada brauzer GPS qo'llab-quvvatlanmaydi. Pastga Google/Apple/Yandex Maps havolasini joylang yoki bot chatidan yuboring."
        );
        setIsGettingGps(false);
        return;
      }

      // Hard safety timeout so Safari/iOS can never spin indefinitely
      gpsTimeoutGuardRef.current = window.setTimeout(() => {
        if (attemptId !== gpsAttemptIdRef.current) return;
        clearGpsWatchers();
        setGpsNotice(formatGeoErrorMessage(3));
        setIsGettingGps(false);
      }, 18000);

      // Call synchronously on user tap with enableHighAccuracy: false first so iOS Safari resolves
      // quickly indoors via Wi-Fi/Cellular without losing user gesture context
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (attemptId !== gpsAttemptIdRef.current) return;
          applyDetectedCoordinates(position.coords.latitude, position.coords.longitude);
        },
        (firstErr) => {
          if (attemptId !== gpsAttemptIdRef.current) return;
          if (firstErr?.code === 1) {
            clearGpsWatchers();
            setGpsNotice(formatGeoErrorMessage(1));
            setIsGettingGps(false);
            return;
          }

          // Fallback to watchPosition (resolves on iOS Safari when single getCurrentPosition times out)
          if (typeof navigator.geolocation.watchPosition === 'function') {
            let resolved = false;
            gpsWatchIdRef.current = navigator.geolocation.watchPosition(
              (posFallback) => {
                if (resolved || attemptId !== gpsAttemptIdRef.current) return;
                resolved = true;
                applyDetectedCoordinates(posFallback.coords.latitude, posFallback.coords.longitude);
              },
              (watchErr) => {
                if (resolved || attemptId !== gpsAttemptIdRef.current) return;
                resolved = true;
                clearGpsWatchers();
                setGpsNotice(formatGeoErrorMessage(watchErr?.code));
                setIsGettingGps(false);
              },
              { enableHighAccuracy: true, timeout: 10000, maximumAge: 180000 }
            );
          } else {
            clearGpsWatchers();
            setGpsNotice(formatGeoErrorMessage(firstErr?.code));
            setIsGettingGps(false);
          }
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
      );
    };

    // Only use Telegram WebApp.LocationManager when actually running inside Telegram Mini App!
    // In iPhone Safari / Chrome browser, telegram-web-app.js still defines LocationManager,
    // whose init() callback never fires outside Telegram and blocks navigator.geolocation.
    const tg = (window as any).Telegram?.WebApp;
    const isRealTelegramMiniApp = Boolean(
      tg &&
        typeof tg.initData === 'string' &&
        tg.initData.trim().length > 0 &&
        tg.platform &&
        tg.platform !== 'unknown'
    );

    if (isRealTelegramMiniApp) {
      try {
        const locMgr = tg.LocationManager;
        if (locMgr && typeof locMgr.init === 'function' && typeof locMgr.getLocation === 'function') {
          let settled = false;
          const fallbackTimer = window.setTimeout(() => {
            if (settled || attemptId !== gpsAttemptIdRef.current) return;
            settled = true;
            tryNavigatorGeolocation();
          }, 2200);

          locMgr.init(() => {
            if (settled || attemptId !== gpsAttemptIdRef.current) return;
            if (locMgr.isLocationAvailable && locMgr.isAccessGranted !== false) {
              locMgr.getLocation((locData: any) => {
                if (settled || attemptId !== gpsAttemptIdRef.current) return;
                window.clearTimeout(fallbackTimer);
                settled = true;
                if (
                  locData &&
                  Number.isFinite(Number(locData.latitude)) &&
                  Number.isFinite(Number(locData.longitude))
                ) {
                  applyDetectedCoordinates(Number(locData.latitude), Number(locData.longitude));
                } else {
                  tryNavigatorGeolocation();
                }
              });
            } else {
              window.clearTimeout(fallbackTimer);
              settled = true;
              tryNavigatorGeolocation();
            }
          });
          return;
        }
      } catch {
        // fall back to navigator.geolocation
      }
    }

    tryNavigatorGeolocation();
  };

  // Orders State
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [isTermsAccepted, setIsTermsAccepted] = useState(false);
  const termsKey = 'tg_terms_ok_' + String(systemSettings.checkoutNoticeText || '').length + '_' + String(systemSettings.checkoutNoticeText || '').slice(0, 40);
  const termsRemembered = (() => {
    try { return localStorage.getItem('tg_terms_ok') === termsKey; } catch { return false; }
  })();
  const termsOk = isTermsAccepted || termsRemembered;

  // Telegram orqali raqamni bitta tugma bilan olish (Bot API 6.9+). Ishlamasa — qo'lda yoziladi.
  const [contactNotice, setContactNotice] = useState<string | null>(null);
  const requestTelegramPhone = () => {
    const tg = (window as any).Telegram?.WebApp;
    if (!tg || typeof tg.requestContact !== 'function') {
      setContactNotice("Telegram'ning bu versiyasida raqam ulashib bo'lmaydi — qo'lda yozing.");
      return;
    }
    try {
      tg.requestContact((shared: boolean, res: any) => {
        if (!shared) {
          setContactNotice('Raqam ulashilmadi — qo\'lda yozishingiz mumkin.');
          return;
        }
        const raw = res?.responseUnsafe?.contact?.phone_number;
        if (raw) {
          const phone = String(raw).startsWith('+') ? String(raw) : '+' + String(raw);
          setCustomerPhone(phone);
          localStorage.setItem('tg_user_phone', phone);
          setContactNotice(null);
        } else {
          setContactNotice("Raqam botga yuborildi. Bu yerda ko'rinmasa — qo'lda yozing.");
        }
      });
    } catch {
      setContactNotice("Raqam olinmadi — qo'lda yozing.");
    }
  };
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  useEffect(() => {
    const tg = (window as any).Telegram?.WebApp;
    if (tg) {
      try {
        tg.ready?.();
        tg.expand?.();
        const tgUser = tg.initDataUnsafe?.user;
        if (tgUser) {
          const name = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ');
          if (name) {
            setCustomerName(name);
            localStorage.setItem('tg_user_name', name);
          }
        }
      } catch (e) {
        console.error('Telegram WebApp init error:', e);
      }
    }
    loadData();

    const handleRefreshTrigger = () => {
      if (document.visibilityState === 'visible') {
        loadData(true);
      }
    };
    const handleFocus = () => loadData(true);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleRefreshTrigger);
    const interval = setInterval(() => loadData(true), 20000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleRefreshTrigger);
      clearInterval(interval);
    };
  }, []);

  const loadData = async (silent = false) => {
    if (!silent) setIsLoadingCatalog(true);
    setLoadError(null);
    try {
      const [pList, cList, bList, ordersList, stData, promosList, brandsList, savedProfile] = await Promise.all([
        fetchProducts(),
        fetchCategories(),
        fetchBranches(),
        fetchOrders().catch(() => []),
        fetchSettings().catch(() => null),
        fetchPromotions().catch(() => []),
        fetchPartnerBrands().catch(() => []),
        fetchClientSavedProfile().catch(() => null),
      ]);
      setProducts(pList);
      setCategories(cList);
      setBranches(bList);
      setMyOrders(ordersList);
      if (stData) setSystemSettings(stData);
      setPromotions(promosList || []);
      setPartnerBrands(brandsList || []);
      fetchQtyDiscounts()
        .then((list) => setQtyRules(Array.isArray(list) ? list : []))
        .catch(() => setQtyRules([]));
      if (savedProfile) {
        if (typeof savedProfile.hasGuideVideo === 'boolean') {
          setHasGuideVideo(savedProfile.hasGuideVideo);
        }
        if (savedProfile.phone && !localStorage.getItem('tg_user_phone')) {
          setCustomerPhone(savedProfile.phone);
          localStorage.setItem('tg_user_phone', savedProfile.phone);
        }
        if (
          Number.isFinite(Number(savedProfile.lat)) &&
          Number.isFinite(Number(savedProfile.lng)) &&
          !gpsLocation
        ) {
          const coords = {
            lat: Number(Number(savedProfile.lat).toFixed(6)),
            lng: Number(Number(savedProfile.lng).toFixed(6)),
          };
          setGpsLocation(coords);
          localStorage.setItem('tg_user_gps', JSON.stringify(coords));
          if (!localStorage.getItem('tg_user_address')) {
            const addr = `GPS: ${coords.lat}, ${coords.lng}`;
            setDeliveryAddress(addr);
            localStorage.setItem('tg_user_address', addr);
          }
        }
      }
      if (bList.length > 0) {
        setSelectedBranch((prev) => (prev && bList.some((b) => b.id === prev.id) ? prev : bList[0]));
      }

      if (!deepLinkedProductHandledRef.current && typeof window !== 'undefined') {
        deepLinkedProductHandledRef.current = true;
        const params = new URLSearchParams(window.location.search);
        const targetCode =
          params.get('product')?.trim() ||
          params.get('sku')?.trim() ||
          params.get('code')?.trim() ||
          '';
        if (targetCode) {
          const disabledSet = new Set((cList || []).filter((c) => c.isHidden).map((c) => c.id));
          const initialBranchId = bList?.[0]?.id;
          const activeList = (pList || []).filter(
            (p) => !p.isHidden && !disabledSet.has(p.categoryId) && isProductInStock(p, initialBranchId)
          );
          const matchedActive = findProductByScannedCode(targetCode, activeList);
          if (matchedActive) {
            setActiveTab('catalog');
            setSelectedCategory('all');
            setSearchQuery(matchedActive.nameUz);
            setModalSize(matchedActive.sizes?.[0] || '');
            setModalColor(matchedActive.colors?.[0] || '');
            setSelectedProductModal(matchedActive);
          } else {
            const matchedAny = findProductByScannedCode(targetCode, pList || []);
            setActiveTab('catalog');
            setScanFeedback(
              matchedAny
                ? `"${matchedAny.nameUz}" hozirda qoldiqda tugagan yoki vaqtincha yashirilgan.`
                : "Flayerdagi QR kod bo'yicha faol mahsulot topilmadi."
            );
          }
        }
      }
    } catch (err: any) {
      if (!silent) setLoadError(err?.message || "Ma'lumotlarni yuklab bo'lmadi");
    } finally {
      if (!silent) setIsLoadingCatalog(false);
    }
  };

  const handleSendAiPrompt = async (customPrompt?: string) => {
    const query = (customPrompt ?? aiInput).trim();
    if (!query || isAiThinking) return;

    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: query,
    };
    const nextHistory = [...aiMessages, userMsg];
    setAiMessages(nextHistory);
    if (!customPrompt) setAiInput('');
    setIsAiThinking(true);

    try {
      const res = await askClientAiConsultant({
        message: query,
        branchId: selectedBranch?.id,
        cart: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        history: aiMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      });
      setAiMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.text,
          recommendedProducts: res.recommendedProducts || [],
        },
      ]);
    } catch (err: any) {
      setAiMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: err?.message || "AI Maslahatchi xizmatiga ulanib bo'lmadi.",
          isError: true,
        },
      ]);
    } finally {
      setIsAiThinking(false);
    }
  };

  const disabledCategoryIds = new Set(
    categories.filter((c) => Boolean(c.isHidden)).map((c) => c.id)
  );

  // Clients strictly see only active, non-hidden products whose category is active and stock > 0
  const availableProducts = products.filter((p) => {
    if (p.isHidden) return false;
    if (p.categoryId && disabledCategoryIds.has(p.categoryId)) return false;
    return isProductInStock(p, selectedBranch?.id);
  });

  // Hamkor brend tanlansa: admin ulagan kategoriyalar bo'yicha (ulanmagan bo'lsa — mahsulotdagi brend nomi bo'yicha)
  const selectedBrand = selectedBrandId ? partnerBrands.find((b) => b.id === selectedBrandId) || null : null;
  const brandCategorySet = new Set(selectedBrand?.categoryIds || []);
  const matchesSelectedBrand = (p: Product) => {
    if (!selectedBrand) return true;
    if (brandCategorySet.size > 0) return brandCategorySet.has(p.categoryId);
    const bn = selectedBrand.name.trim().toLowerCase();
    return Boolean(p.brand && p.brand.toLowerCase().includes(bn)) || p.nameUz.toLowerCase().includes(bn);
  };
  const brandScopedProducts = availableProducts.filter(matchesSelectedBrand);

  const effectiveUnitPrice = (p: Product) =>
    p.discountPrice && Number(p.discountPrice) > 0 && Number(p.discountPrice) < Number(p.price)
      ? Number(p.discountPrice)
      : Number(p.price);

  const todayIso = new Date().toISOString().slice(0, 10);
  const activeQtyRules = [...qtyRules]
    .filter((r) => isQtyRuleActive(r, todayIso))
    .sort((a, b) => {
      const aInfo = getQtyRuleType(a) === 'info' ? 1 : 0;
      const bInfo = getQtyRuleType(b) === 'info' ? 1 : 0;
      if (aInfo !== bInfo) return aInfo - bInfo;
      return (b.percent || 0) - (a.percent || 0) || (b.discountValue || 0) - (a.discountValue || 0);
    });
  const activePromotions = promotions.filter(
    (p) => p.active && (!p.startDate || todayIso >= p.startDate) && (!p.endDate || todayIso <= p.endDate)
  );
  const selectedDiscountRule = selectedDiscountRuleId
    ? activeQtyRules.find((r) => r.id === selectedDiscountRuleId) || null
    : null;
  const qtyRuleForProduct = (p: Product) =>
    activeQtyRules.find(
      (r) =>
        !(getQtyRuleType(r) === 'info' && r.scope === 'all') &&
        qtyRuleMatches(r, { productId: p.id, categoryId: p.categoryId, brand: p.brand })
    );
  const hasProductDiscount = (p: Product) =>
    Boolean(p.isPromotional) ||
    effectiveUnitPrice(p) < Number(p.price) ||
    Boolean(qtyRuleForProduct(p));

  const visibleCategories = categories.filter(
    (c) => !c.isHidden && brandScopedProducts.some((p) => p.categoryId === c.id)
  );

  useEffect(() => {
    if (
      selectedCategory !== 'all' &&
      selectedCategory !== 'promo' &&
      !visibleCategories.some((c) => c.id === selectedCategory)
    ) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, visibleCategories.length]);

  useEffect(() => {
    if (selectedDiscountRuleId && !activeQtyRules.some((r) => r.id === selectedDiscountRuleId)) {
      setSelectedDiscountRuleId(null);
    }
  }, [selectedDiscountRuleId, qtyRules]);

  const handleQrCodeDetected = (rawCode: string) => {
    setScanFeedback(null);
    setSelectedDiscountRuleId(null);
    const term = extractSearchTermFromQr(rawCode);
    const matchedAvailable = findProductByScannedCode(rawCode, availableProducts);
    if (matchedAvailable) {
      setSelectedCategory('all');
      setSearchQuery(matchedAvailable.nameUz);
      setSelectedProductModal(matchedAvailable);
      setModalSize(matchedAvailable.sizes && matchedAvailable.sizes.length > 0 ? matchedAvailable.sizes[0] : '');
      setModalColor(matchedAvailable.colors && matchedAvailable.colors.length > 0 ? matchedAvailable.colors[0] : '');
      return;
    }

    const matchedUnavailable = findProductByScannedCode(rawCode, products);
    if (matchedUnavailable) {
      setSelectedCategory('all');
      setSearchQuery('');
      setScanFeedback(
        `"${matchedUnavailable.nameUz}" mahsulotining qoldig'i tugagan yoki vaqtincha o'chirilgan.`
      );
      return;
    }

    setSelectedCategory('all');
    setSearchQuery(term);
    if (term) {
      setScanFeedback(`"${term}" kodi bo'yicha omborda mavjud mahsulot topilmadi.`);
    }
  };

  const categoryOrder = new Map<string, number>(categories.map((c, i) => [c.id, i]));
  const baseProductsForFilter = selectedDiscountRule ? availableProducts : brandScopedProducts;
  const filteredProducts = baseProductsForFilter.filter((p) => {
    const matchRule = selectedDiscountRule
      ? qtyRuleMatches(selectedDiscountRule, { productId: p.id, categoryId: p.categoryId, brand: p.brand })
      : true;
    const matchCat = selectedDiscountRule
      ? true
      : selectedCategory === 'all' ||
        (selectedCategory === 'promo' ? hasProductDiscount(p) : p.categoryId === selectedCategory);
    const q = searchQuery.toLowerCase().trim();
    const matchSearch =
      !q ||
      p.nameUz.toLowerCase().includes(q) ||
      (p.nameRu && p.nameRu.toLowerCase().includes(q)) ||
      (p.sku && p.sku.toLowerCase().includes(q)) ||
      (p.barcode && p.barcode.toLowerCase().includes(q)) ||
      (p.brand && p.brand.toLowerCase().includes(q)) ||
      (p.salesDocId && p.salesDocId.toLowerCase().includes(q)) ||
      (p.salesDocCode1C && p.salesDocCode1C.toLowerCase().includes(q));
    return matchRule && matchCat && matchSearch;
  }).sort(
    (a, b) =>
      (categoryOrder.get(a.categoryId) ?? 9999) - (categoryOrder.get(b.categoryId) ?? 9999) ||
      Number(Boolean(b.isPopular)) - Number(Boolean(a.isPopular)) ||
      a.nameUz.localeCompare(b.nameUz)
  );

  // "Hammasi" ko'rinishida mahsulotlar kategoriya bo'yicha alohida bo'limlarda chiqadi (aralashib ketmaydi)
  const isGroupedView = selectedCategory === 'all' && !selectedDiscountRule && !searchQuery.trim();
  const productGroups: Array<{ id: string; title: string; items: Product[] }> = (() => {
    if (!isGroupedView) return [{ id: 'flat', title: '', items: filteredProducts }];
    const map = new Map<string, Product[]>();
    filteredProducts.forEach((p) => {
      const k = p.categoryId || '_none';
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(p);
    });
    return Array.from(map.entries()).map(([id, items]) => ({
      id,
      title: categories.find((c) => c.id === id)?.nameUz || 'Boshqa mahsulotlar',
      items,
    }));
  })();

  const contextualDiscountRules: QtyDiscountRule[] = selectedDiscountRule
    ? [selectedDiscountRule]
    : selectedCategory === 'promo'
      ? activeQtyRules
      : selectedCategory !== 'all'
        ? activeQtyRules.filter(
            (r) =>
              (r.scope === 'category' && r.targetIds.includes(selectedCategory)) ||
              (r.scope === 'product' && filteredProducts.some((p) => r.targetIds.includes(p.id)))
          )
        : selectedBrand
          ? activeQtyRules.filter(
              (r) =>
                r.scope === 'brand' &&
                r.targetIds.some((t) => t.trim().toLowerCase() === selectedBrand.name.trim().toLowerCase())
            )
          : [];

  const getRuleScopeNoun = (rule: QtyDiscountRule | null): string | undefined => {
    if (!rule) return undefined;
    if (rule.scope === 'category' && rule.targetIds.length === 1) {
      const cat = categories.find((c) => c.id === rule.targetIds[0]);
      const clean = cat?.nameUz?.replace(/\(.*?\)/g, '').trim();
      return clean ? clean.toLowerCase() : undefined;
    }
    if (rule.scope === 'brand' && rule.targetIds.length === 1) {
      return rule.targetIds[0].trim();
    }
    return undefined;
  };

  const openDiscountRuleInCatalog = (ruleId: string, toggleIfSame = false) => {
    setSelectedBrandId(null);
    setSelectedCategory('all');
    setSearchQuery('');
    setSelectedDiscountRuleId((prev) => (toggleIfSame && prev === ruleId ? null : ruleId));
    setActiveTab('catalog');
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {}
  };

  const minOrderAmount = Number(systemSettings.minOrderAmountClient) || 0;
  const hasPromoProducts = brandScopedProducts.some(hasProductDiscount);
  // Savatda: ma'lumotlar bir marta to'ldirilgan bo'lsa — ixcham blok, "O'zgartirish" bilan ochiladi
  // Birinchi marta to'ldirilayotganda forma ochiq turadi; "Saqlash" bosilgach ixcham ko'rinishga o'tadi
  const [isEditingDelivery, setIsEditingDelivery] = useState(
    () =>
      !(
        customerPhone.trim().length >= 9 &&
        deliveryAddress.trim().length >= 4 &&
        (!systemSettings.isGeolocationRequiredForClient || Boolean(gpsLocation))
      )
  );
  const deliveryReady =
    customerPhone.trim().length >= 9 &&
    deliveryAddress.trim().length >= 4 &&
    (!systemSettings.isGeolocationRequiredForClient || Boolean(gpsLocation));
  const deliveryCompact = deliveryReady && !isEditingDelivery;
  const lastOrder: Order | null =
    myOrders.length > 0
      ? [...myOrders].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0]
      : null;

  const addToCart = (product: Product, size?: string, color?: string) => {
    if (!isProductInStock(product, selectedBranch?.id)) {
      setCartNotice(`"${product.nameUz}" mahsuloti omborda qolmagan.`);
      return;
    }
    if (!(Number(product.price) > 0)) {
      setCartNotice(`"${product.nameUz}" mahsulotining sotuv narxi yangilanmoqda.`);
      return;
    }
    setCartNotice(null);

    const selSize = size || (product.sizes && product.sizes.length > 0 ? product.sizes[0] : undefined);
    const selColor = color || (product.colors && product.colors.length > 0 ? product.colors[0] : undefined);

    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) =>
          item.product.id === product.id &&
          item.selectedSize === selSize &&
          item.selectedColor === selColor
      );
      if (existingIndex > -1) {
        return prev.map((item, idx) =>
          idx === existingIndex ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1, selectedSize: selSize, selectedColor: selColor }];
    });
  };

  const updateCartQty = (productId: string, delta: number, selectedSize?: string, selectedColor?: string) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (
            item.product.id === productId &&
            item.selectedSize === selectedSize &&
            item.selectedColor === selectedColor
          ) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as Array<{ product: Product; quantity: number; selectedSize?: string; selectedColor?: string }>
    );
  };

  const getItemQtyInCart = (productId: string) =>
    cart.filter((i) => i.product.id === productId).reduce((sum, item) => sum + item.quantity, 0);

  const cartSubtotal = cart.reduce(
    (acc, item) => acc + effectiveUnitPrice(item.product) * item.quantity,
    0
  );
  const productDiscountSavings = cart.reduce(
    (acc, item) => acc + Math.max(0, Number(item.product.price) - effectiveUnitPrice(item.product)) * item.quantity,
    0
  );
  const deliveryFee = 0;
  // SalesDoctor va admin chegirmalari (buyurtmada server qayta hisoblaydi)
  const qtyDisc = calcQtyDiscounts(
    activeQtyRules,
    cart.map((c) => ({
      productId: c.product.id,
      categoryId: c.product.categoryId,
      brand: c.product.brand,
      quantity: c.quantity,
      lineTotal: effectiveUnitPrice(c.product) * c.quantity,
    })),
    todayIso
  );
  const finalCartTotal = Math.max(0, cartSubtotal - discountAmount - qtyDisc.total + deliveryFee);
  const totalCartSavings = Math.round(productDiscountSavings + discountAmount + qtyDisc.total);
  const cartTotalItemsCount = cart.reduce((a, b) => a + b.quantity, 0);

  // Telegram'ning pastki katta tugmasi (MainButton): katalogda savat bo'lsa "Savat · N ta · summa"
  const goToCartRef = useRef<() => void>(() => {});
  goToCartRef.current = () => setActiveTab('cart');
  useEffect(() => {
    const mb = (window as any).Telegram?.WebApp?.MainButton;
    if (!mb) return;
    const handler = () => goToCartRef.current();
    if (activeTab === 'catalog' && cart.length > 0) {
      try {
        mb.setParams?.({
          text:
            minOrderAmount > 0 && finalCartTotal < minOrderAmount
              ? `Savat · ${finalCartTotal.toLocaleString('ru-RU')} so'm · yana ${(minOrderAmount - finalCartTotal).toLocaleString('ru-RU')}`
              : `Savat · ${cartTotalItemsCount} ta · ${finalCartTotal.toLocaleString('ru-RU')} so'm`,
          color: '#C8102E',
          text_color: '#FFFFFF',
          is_visible: true,
          is_active: true,
        });
        mb.onClick?.(handler);
      } catch {}
    } else {
      try { mb.hide?.(); } catch {}
    }
    return () => {
      try { mb.offClick?.(handler); } catch {}
    };
  }, [activeTab, cart.length, cartTotalItemsCount, finalCartTotal, minOrderAmount]);
  const hasTelegramMainButton = Boolean((window as any).Telegram?.WebApp?.initData && (window as any).Telegram?.WebApp?.MainButton);

  const applyPromo = (overrideCode?: string) => {
    setPromoFeedback(null);
    const code = (overrideCode !== undefined ? overrideCode : promoCode).trim().toUpperCase();
    if (!code) {
      setDiscountAmount(0);
      setAppliedPromoCode('');
      setPromoFeedback('Promo-kodni kiriting.');
      return;
    }
    const matched = activePromotions.find((p) => p.code.trim().toUpperCase() === code);
    if (!matched) {
      setDiscountAmount(0);
      setAppliedPromoCode('');
      setPromoFeedback('Bunday faol promo-kod topilmadi.');
      return;
    }
    if (cartSubtotal < matched.minOrderAmount) {
      const missing = matched.minOrderAmount - cartSubtotal;
      const benefit =
        matched.discountType === 'percent'
          ? Math.round((matched.minOrderAmount * matched.discountValue) / 100)
          : Math.min(matched.minOrderAmount, matched.discountValue);
      setDiscountAmount(0);
      setAppliedPromoCode('');
      setPromoFeedback(
        `"${matched.code}" uchun yana ${formatUzs(missing)} so'mlik mahsulot kam — yetkazsangiz ${
          matched.discountType === 'percent' ? '~' : ''
        }${formatUzs(benefit)} so'm foyda qilasiz!`
      );
      return;
    }
    const calcDiscount =
      matched.discountType === 'percent'
        ? Math.round((cartSubtotal * matched.discountValue) / 100)
        : Math.min(cartSubtotal, matched.discountValue);
    setDiscountAmount(calcDiscount);
    setAppliedPromoCode(matched.code.trim().toUpperCase());
    setPromoFeedback(`"${matched.code}" qo'llandi: −${formatUzs(calcDiscount)} so'm foyda`);
  };

  useEffect(() => {
    if (!appliedPromoCode) return;
    if (cartSubtotal <= 0) {
      setDiscountAmount(0);
      setAppliedPromoCode('');
      setPromoFeedback(null);
      return;
    }
    const matched = activePromotions.find((p) => p.code.trim().toUpperCase() === appliedPromoCode);
    if (!matched) {
      setDiscountAmount(0);
      setAppliedPromoCode('');
      setPromoFeedback(null);
      return;
    }
    if (cartSubtotal < matched.minOrderAmount) {
      const missing = matched.minOrderAmount - cartSubtotal;
      const benefit =
        matched.discountType === 'percent'
          ? Math.round((matched.minOrderAmount * matched.discountValue) / 100)
          : Math.min(matched.minOrderAmount, matched.discountValue);
      setDiscountAmount(0);
      setAppliedPromoCode('');
      setPromoFeedback(
        `"${matched.code}" uchun yana ${formatUzs(missing)} so'mlik mahsulot kam — yetkazsangiz ${
          matched.discountType === 'percent' ? '~' : ''
        }${formatUzs(benefit)} so'm foyda qilasiz!`
      );
      return;
    }
    const nextDisc =
      matched.discountType === 'percent'
        ? Math.round((cartSubtotal * matched.discountValue) / 100)
        : Math.min(cartSubtotal, matched.discountValue);
    if (nextDisc !== discountAmount) {
      setDiscountAmount(nextDisc);
      setPromoFeedback(`"${matched.code}" qo'llandi: −${formatUzs(nextDisc)} so'm foyda`);
    }
  }, [cartSubtotal, appliedPromoCode, promotions]);

  const handleSelectPromoFromBanner = (code: string) => {
    const normalized = code.trim().toUpperCase();
    setPromoCode(normalized);
    if (cart.length === 0) {
      setScanFeedback(`"${normalized}" promo-kodi tayyorlandi — avval mahsulot qo'shing, so'ng savatda qo'llang.`);
      return;
    }
    applyPromo(normalized);
    setActiveTab('cart');
  };

  const handlePlaceOrder = async () => {
    if (cart.length === 0) return;
    setCartNotice(null);

    for (const c of cart) {
      if (!isProductInStock(c.product, selectedBranch?.id)) {
        setCartNotice(`"${c.product.nameUz}" mahsuloti omborda tugagan! Savatdan olib tashlang.`);
        return;
      }
    }

    if (finalCartTotal < systemSettings.minOrderAmountClient) {
      setCartNotice(
        `Minimal buyurtma summasi: ${systemSettings.minOrderAmountClient.toLocaleString()} UZS. Hozirgi summa: ${finalCartTotal.toLocaleString()} UZS.`
      );
      return;
    }

    if (!customerPhone.trim() || customerPhone.trim().length < 9) {
      setCartNotice("Iltimos, aloqa uchun telefon raqamingizni kiriting!");
      return;
    }

    if (systemSettings.isGeolocationRequiredForClient && !gpsLocation) {
      setCartNotice("Geolokatsiya majburiy! 'Mening joylashuvimni aniqlash (GPS)' tugmasini bosing.");
      return;
    }

    if (!deliveryAddress.trim() || deliveryAddress.trim().length < 4) {
      setCartNotice("Iltimos, do'kon manzilini kiriting!");
      return;
    }

    if (systemSettings.checkoutNoticeEnabled !== false && systemSettings.checkoutNoticeText && !termsOk) {
      setCartNotice("Shartlarga rozilik katakchasini belgilang!");
      return;
    }

    setIsPlacingOrder(true);
    try {
      const orderItems = cart.map((c) => {
        const uPrice = effectiveUnitPrice(c.product);
        return {
          productId: c.product.id,
          productName: `${c.product.nameUz}${c.selectedSize ? ` (${c.selectedSize})` : ''}${c.selectedColor ? ` [${c.selectedColor}]` : ''}`,
          barcode: c.product.barcode || '',
          quantity: c.quantity,
          unitPrice: uPrice,
          totalPrice: uPrice * c.quantity,
          image: getAutoProductImage(c.product),
          selectedSize: c.selectedSize,
          selectedColor: c.selectedColor,
        };
      });

      const tgUserId = (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id;

      const newOrder = await createOrder({
        branchId: selectedBranch?.id || branches[0]?.id || '',
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerTelegramId: tgUserId ? String(tgUserId) : undefined,
        items: orderItems,
        subtotal: cartSubtotal,
        discountTotal: discountAmount,
        promoCode: appliedPromoCode || undefined,
        cashbackUsed: 0,
        deliveryFee,
        finalTotal: finalCartTotal,
        paymentMethod,
        deliveryType: 'standard',
        deliveryAddress: {
          address: deliveryAddress.trim(),
          notes: orderComment.trim(),
          lat: gpsLocation?.lat,
          lng: gpsLocation?.lng,
        },
      });

      setActiveOrder(newOrder);
      setMyOrders((prev) => [newOrder, ...prev]);
      setCart([]);
      setDiscountAmount(0);
      setPromoCode('');
      setAppliedPromoCode('');
      setPromoFeedback(null);
      setActiveTab('order_success');
    } catch (err: any) {
      setCartNotice(err?.message || "Buyurtma yuborishda xatolik yuz berdi. Qaytadan urinib ko'ring.");
    } finally {
      setIsPlacingOrder(false);
    }
  };

  // Oldingi buyurtmani o'sha miqdorlar bilan savatga qaytaradi (omborda qolgani bilan cheklanadi)
  const handleReorder = (order: Order) => {
    const missing: string[] = [];
    const next = cart.map((c) => ({ ...c }));
    {
      order.items.forEach((item) => {
        const p = availableProducts.find((prod) => prod.id === item.productId);
        if (!p) {
          missing.push(item.productName);
          return;
        }
        const stock = getTotalStock(p, selectedBranch?.id);
        const existing = next.find((c) => c.product.id === p.id && !c.selectedSize && !c.selectedColor);
        const wanted = Math.max(1, Number(item.quantity) || 1);
        if (existing) {
          existing.quantity = Math.min(stock, existing.quantity + wanted);
        } else {
          next.push({ product: p, quantity: Math.min(stock, wanted) });
        }
      });
    }
    setCart(next.filter((c) => c.quantity > 0));
    setCartNotice(missing.length > 0 ? `Omborda tugagan: ${missing.join(', ')}` : null);
    setActiveTab('cart');
  };

  const handleDownloadNakladnoy = (order: Order) => {
    exportToExcel({
      filename: `Nakladnoy_${order.orderNumber}`,
      title: `NDGROUP B2B — Nakladnoy № ${order.orderNumber}`,
      subtitle: `Mijoz: ${order.customerName} (${order.customerPhone}) | Manzil: ${order.deliveryAddress?.address || ''}`,
      columns: [
        { header: '№', key: 'idx', align: 'center' },
        { header: 'Mahsulot Nomi', key: 'productName', align: 'left' },
        { header: 'Soni', key: 'quantity', align: 'center' },
        { header: 'Birlik Narxi (UZS)', key: 'unitPrice', align: 'right' },
        { header: 'Jami Summa (UZS)', key: 'totalPrice', align: 'right' },
      ],
      data: order.items.map((i, idx) => ({
        idx: idx + 1,
        productName: i.productName,
        quantity: i.quantity,
        unitPrice: i.unitPrice.toLocaleString('uz-UZ'),
        totalPrice: i.totalPrice.toLocaleString('uz-UZ'),
      })),
      summary: {
        productName: "JAMI TO'LOV SUMMASI:",
        totalPrice: `${order.finalTotal.toLocaleString('uz-UZ')} UZS`,
      },
    });
  };

  const navItems: Array<{
    id: TabType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    isActiveCheck?: (tab: TabType) => boolean;
  }> = [
    { id: 'catalog', label: 'Katalog', icon: Home },
    { id: 'cart', label: 'Savat', icon: ShoppingBag, badge: cartTotalItemsCount },
    { id: 'ai', label: 'AI Maslahat', icon: Bot },
    {
      id: 'orders',
      label: 'Buyurtmalar',
      icon: Clock,
      isActiveCheck: (t) => t === 'orders' || t === 'order_success',
    },
    { id: 'profile', label: 'Profil', icon: User },
  ];

  const brandName = systemSettings.companyName?.trim() || storeSettings.storeName || 'Namdistribution group';
  const brandCode = storeSettings.storeBadge || 'NDGROUP';
  const companyInfo =
    systemSettings.companyInfoText?.trim() ||
    "Namangan va vodiy bo'ylab ulgurji savdo hamda tezkor distributsiya xizmati.";
  // Savdo bo'limi raqami (admin sozlamasida bo'lmasa — rasmiy savdo bo'limi raqami)
  const rawContactPhone = systemSettings.contactPhone?.trim() || '';
  const contactPhone =
    rawContactPhone && !/^\+?998\s?90\s?123\s?45\s?67$/.test(rawContactPhone) ? rawContactPhone : '+998 99 362 31 33';
  const contactPhoneTel = normalizePhoneForTel(contactPhone);
  const contactPhoneDisplay = formatPhoneDisplay(contactPhone) || contactPhone;
  const contactPhoneHref = contactPhoneTel ? `tel:${contactPhoneTel}` : '';

  const openExternalCallPage = (rawPhone: string, isSales: boolean): boolean => {
    const tgApp = (window as any).Telegram?.WebApp;
    if (!tgApp?.openLink) return false;
    const tel = normalizePhoneForTel(rawPhone);
    const url = `${window.location.origin}/call${isSales || !tel ? '' : `?phone=${encodeURIComponent(tel)}`}`;
    try {
      tgApp.openLink(url);
      return true;
    } catch {
      return false;
    }
  };

  const handleDialClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    rawPhone: string,
    meta: { title: string; isSales?: boolean; telegram?: string }
  ) => {
    const tel = normalizePhoneForTel(rawPhone);
    const display = formatPhoneDisplay(rawPhone) || rawPhone;
    if (!tel) {
      e.preventDefault();
      setCallSheet({ phone: display, title: meta.title, telegram: meta.telegram });
      return;
    }
    const tgApp = (window as any).Telegram?.WebApp;
    const isTgMiniApp = Boolean(tgApp?.initData);
    if (!isTgMiniApp) {
      return;
    }
    const platform = String(tgApp?.platform || '').toLowerCase();
    // Telegram iOS/macOS WKWebView blocks direct tel: links — open external browser /call page with 1-tap dialer
    if (platform === 'ios' || platform === 'macos') {
      e.preventDefault();
      if (!openExternalCallPage(tel, Boolean(meta.isSales))) {
        setCallSheet({ phone: display, title: meta.title, telegram: meta.telegram });
      }
      return;
    }
    // Telegram Android / other clients: let native <a href="tel:..."> open the dialer; show fallback sheet only if still visible
    clearPendingDialFallbackTimer();
    let dialerOpened = false;
    const onVis = () => {
      if (document.hidden) markOpened();
    };
    const cleanup = () => {
      clearPendingDialFallbackTimer();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', markOpened);
      window.removeEventListener('pagehide', markOpened);
    };
    const markOpened = () => {
      dialerOpened = true;
      cleanup();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', markOpened);
    window.addEventListener('pagehide', markOpened);
    pendingDialFallbackTimer = window.setTimeout(() => {
      cleanup();
      if (!dialerOpened && !document.hidden) {
        setCallSheet({ phone: display, title: meta.title, telegram: meta.telegram });
      }
    }, 650);
  };

  const hasFloatingCartDock = cart.length > 0 && activeTab === 'catalog' && !hasTelegramMainButton;
  const hasMinOrderBar = hasFloatingCartDock && minOrderAmount > 0 && finalCartTotal < minOrderAmount;
  const topCatalogPending = activeTab === 'catalog' ? qtyDisc.pending[0] : undefined;
  const topPendingKey = topCatalogPending
    ? `${topCatalogPending.ruleId}:${topCatalogPending.qty}:${cartTotalItemsCount}`
    : '';
  const showCatalogPendingToast = Boolean(
    topCatalogPending &&
      !contextualDiscountRules.some((r) => r.id === topCatalogPending.ruleId) &&
      dismissedPendingKey !== topPendingKey
  );
  const mainBottomPadClass =
    hasFloatingCartDock && showCatalogPendingToast
      ? hasMinOrderBar
        ? 'pb-[calc(16rem+env(safe-area-inset-bottom))]'
        : 'pb-[calc(14.5rem+env(safe-area-inset-bottom))]'
      : hasFloatingCartDock
        ? hasMinOrderBar
          ? 'pb-[calc(12rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(10rem+env(safe-area-inset-bottom))]'
        : showCatalogPendingToast
          ? 'pb-[calc(9.5rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]';

  return (
    <div className="tg-mobile-root relative flex flex-col h-[var(--tg-viewport-stable-height,100dvh)] w-full max-w-full bg-[#F5F6F8] text-neutral-900 font-sans overflow-hidden">
      <AnimatePresence>
        {callSheet && (() => {
          const sheetTel = normalizePhoneForTel(callSheet.phone);
          const sheetDisplay = formatPhoneDisplay(callSheet.phone) || callSheet.phone;
          const isSalesSheet = Boolean(callSheet.telegram) || (sheetTel !== '' && sheetTel === contactPhoneTel);
          const canOpenExternal = Boolean(
            (window as any).Telegram?.WebApp?.initData && (window as any).Telegram?.WebApp?.openLink
          );
          return (
          <motion.div
            key="call-sheet"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] bg-black/50 flex items-end justify-center"
            onClick={() => {
              setCallSheet(null);
              setCallCopied(false);
            }}
          >
            <motion.div
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white rounded-t-3xl p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))] space-y-2.5"
              role="dialog"
              aria-label="Qo'ng'iroq qilish"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wide">{callSheet.title}</span>
                <button
                  type="button"
                  onClick={() => {
                    setCallSheet(null);
                    setCallCopied(false);
                  }}
                  className="w-9 h-9 rounded-full bg-neutral-100 flex items-center justify-center cursor-pointer"
                  aria-label="Yopish"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-2xl font-black tabular-nums text-neutral-900 text-center select-all py-1">
                {sheetDisplay}
              </div>
              {sheetTel && (
                <a
                  href={`tel:${sheetTel}`}
                  className="w-full min-h-[50px] rounded-2xl bg-[#C8102E] hover:bg-[#A50D26] text-white font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <PhoneCall className="w-4 h-4" />
                  Qo&apos;ng&apos;iroq qilish
                </a>
              )}
              {canOpenExternal && sheetTel && (
                <button
                  type="button"
                  onClick={() => openExternalCallPage(sheetTel, isSalesSheet)}
                  className="w-full min-h-[46px] rounded-2xl bg-neutral-900 hover:bg-black text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  Brauzerda ochib qo&apos;ng&apos;iroq qilish
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const num = sheetDisplay;
                  try {
                    await navigator.clipboard.writeText(num);
                  } catch {
                    const ta = document.createElement('textarea');
                    ta.value = num;
                    document.body.appendChild(ta);
                    ta.select();
                    try {
                      document.execCommand('copy');
                    } catch {
                      /* nusxa olinmadi */
                    }
                    ta.remove();
                  }
                  setCallCopied(true);
                }}
                className="w-full min-h-[46px] rounded-2xl bg-neutral-100 hover:bg-neutral-200 text-neutral-900 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                {callCopied ? 'Raqam nusxalandi ✓' : 'Raqamni nusxalash'}
              </button>
              {callSheet.telegram && (
                <a
                  href={callSheet.telegram}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    const link = callSheet.telegram as string;
                    const tgApp = (window as any).Telegram?.WebApp;
                    if (tgApp?.openTelegramLink && tgApp?.initData) {
                      e.preventDefault();
                      tgApp.openTelegramLink(link);
                    }
                  }}
                  className="w-full min-h-[46px] rounded-2xl bg-[#1E1E1E] hover:bg-black text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Telegram&apos;da yozish
                </a>
              )}
              <p className="text-[11px] text-neutral-500 text-center leading-snug pt-0.5">
                Telegram ichida terish oynasi ochilmasa, brauzer tugmasini bosing yoki raqamni nusxalang.
              </p>
            </motion.div>
          </motion.div>
          );
        })()}
      </AnimatePresence>
      {/* 0. DISTINCTIVE CENTERED BRAND SPLASH INTRO */}
      <AnimatePresence>
        {showSplash && (
          <motion.div
            key="ndgroup-splash"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.04 }}
            transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
            onClick={() => setShowSplash(false)}
            className="fixed inset-0 z-50 bg-[#0B0D11] flex flex-col items-center justify-center px-6 cursor-pointer select-none overflow-hidden"
          >
            {/* Ambient radial focal glow */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 50% 44%, rgba(220, 38, 38, 0.20) 0%, rgba(17, 19, 24, 0.4) 42%, transparent 72%)',
              }}
            />

            <div className="relative flex flex-col items-center text-center">
              {/* Precision Orbital Emblem + Official Logo */}
              <div className="relative w-36 h-36 flex items-center justify-center">
                {/* Rotating dashed outer calibration ring */}
                <motion.svg
                  viewBox="0 0 144 144"
                  className="absolute inset-0 w-full h-full"
                  initial={{ rotate: -30, opacity: 0 }}
                  animate={{ rotate: 90, opacity: 0.55 }}
                  transition={{ duration: 1.5, ease: EASE_OUT_EXPO }}
                >
                  <circle
                    cx="72"
                    cy="72"
                    r="68"
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="1"
                    strokeDasharray="4 6"
                  />
                </motion.svg>

                {/* Crimson sweep arc */}
                <motion.svg
                  viewBox="0 0 144 144"
                  className="absolute inset-0 w-full h-full -rotate-90"
                >
                  <motion.circle
                    cx="72"
                    cy="72"
                    r="60"
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    initial={{ pathLength: 0, opacity: 0.3 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: 1.05, ease: EASE_OUT_EXPO }}
                  />
                </motion.svg>

                {/* Central Logo Container */}
                <motion.div
                  initial={{ scale: 0.55, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.08 }}
                  className="relative w-24 h-24 rounded-full bg-white p-1 ring-2 ring-red-600/90 shadow-2xl shadow-[#C8102E]/25 overflow-hidden"
                >
                  <img
                    src="/brand/nd-logo.webp"
                    alt={brandName}
                    className="w-full h-full object-cover rounded-full"
                  />
                  {/* Diagonal light sheen sweep */}
                  <motion.div
                    aria-hidden="true"
                    initial={{ x: '-140%' }}
                    animate={{ x: '160%' }}
                    transition={{ duration: 0.85, delay: 0.35, ease: 'easeInOut' }}
                    className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/50 to-transparent skew-x-[-20deg] pointer-events-none"
                  />
                </motion.div>
              </div>

              {/* Brand Wordmark & Line Reveal */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.28, ease: EASE_OUT_EXPO }}
                className="mt-5 space-y-1.5"
              >
                <div className="text-xs font-mono font-bold tracking-[0.28em] text-red-500 uppercase">
                  {brandCode}
                </div>
                <h1 className="text-xl font-extrabold text-white tracking-tight">
                  {brandName}
                </h1>
              </motion.div>

              {/* Center-out hairline progress bar */}
              <motion.div
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 1.1, delay: 0.2, ease: EASE_OUT_EXPO }}
                className="mt-5 w-32 h-[2px] bg-gradient-to-r from-transparent via-red-600 to-transparent origin-center"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. COMPACT PINNED TOP BAR (Respects <= 15% mobile sticky cap) */}
      <header className="sticky top-0 z-30 shrink-0 bg-[#1E1E1E] text-white border-b border-white/10 shadow-sm pt-[env(safe-area-inset-top)]">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <motion.button
              whileTap={{ scale: 0.94 }}
              onClick={() => setActiveTab('catalog')}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white p-0.5 ring-2 ring-red-600 shrink-0 overflow-hidden shadow-sm cursor-pointer"
              aria-label="Katalogga o'tish"
            >
              <img
                src="/brand/nd-logo.webp"
                alt={brandName}
                className="w-full h-full object-cover rounded-full"
              />
            </motion.button>
            <div className="min-w-0 flex-1">
              <div className="font-black text-[15px] sm:text-[17px] tracking-tight leading-none truncate">
                <span className="text-[#C8102E]">ND</span> <span className="text-white">GROUP</span>
              </div>
              <div className="text-[10px] text-neutral-300 font-semibold truncate mt-0.5">
                {activeTab === 'cart'
                  ? 'Savat'
                  : activeTab === 'orders'
                  ? 'Buyurtmalarim'
                  : activeTab === 'profile'
                  ? 'Profil'
                  : activeTab === 'ai'
                  ? 'AI maslahatchi'
                  : 'Doim yangi. Doim ND Group.'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 justify-end">
            {branches.length > 1 && (
              <select
                value={selectedBranch?.id || ''}
                onChange={(e) => {
                  const found = branches.find((b) => b.id === e.target.value) || null;
                  setSelectedBranch(found);
                }}
                aria-label="Filialni tanlash"
                className="bg-[#1B1F27] text-neutral-100 text-[11px] font-bold px-2 py-1.5 min-h-[38px] sm:min-h-[40px] rounded-xl border border-white/10 focus:outline-none focus:border-[#C8102E] max-w-[88px] sm:max-w-[140px] truncate"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            {contactPhoneHref && (
              <motion.a
                href={contactPhoneHref}
                whileTap={{ scale: 0.94 }}
                onClick={(e) =>
                  handleDialClick(e, contactPhone, {
                    title: "Savdo bo'limi",
                    isSales: true,
                    telegram: 'https://t.me/ndGroupadmin',
                  })
                }
                className="min-h-[38px] min-w-[38px] sm:min-h-[40px] px-2.5 min-[480px]:px-3 py-1 flex items-center justify-center gap-1.5 rounded-xl bg-[#C8102E] hover:bg-[#A50D26] text-white transition-colors cursor-pointer shrink-0"
                title={`Bog'lanish: ${contactPhoneDisplay}`}
                aria-label={`Savdo bo'limiga qo'ng'iroq: ${contactPhoneDisplay}`}
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="hidden min-[480px]:block leading-tight text-left">
                  <span className="block text-[9px] font-semibold text-red-100">Savdo bo&apos;limi</span>
                  <span className="block text-[11px] font-extrabold tabular-nums whitespace-nowrap">
                    {contactPhoneDisplay.replace(/^\+998\s?/, '')}
                  </span>
                </span>
              </motion.a>
            )}
            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => setIsGuideModalOpen(true)}
              className="min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl bg-[#2A2A2A] hover:bg-[#C8102E] text-neutral-200 hover:text-white border border-white/10 transition-colors cursor-pointer shrink-0"
              title="Yo'riqnoma video"
              aria-label="Yo'riqnoma video"
            >
              <Film className="w-4 h-4" />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => loadData(false)}
              className="min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl bg-[#1B1F27] hover:bg-[#C8102E] text-neutral-200 hover:text-white border border-white/10 transition-colors cursor-pointer shrink-0"
              title="Katalogni yangilash"
              aria-label="Katalogni yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingCatalog ? 'animate-spin' : ''}`} />
              <span className="sr-only">Yangilash</span>
            </motion.button>
          </div>
        </div>
      </header>

      {/* 2. SCROLLABLE MAIN WORKSPACE (Independent scroll container so footer stays glued) */}
      <main className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain ${mainBottomPadClass}`}>
        <div className="max-w-5xl mx-auto w-full">
          <AnimatePresence mode="wait" initial={false}>
            {/* TAB 1: CATALOG */}
            {activeTab === 'catalog' && (
              <motion.div
                key="tab-catalog"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="p-3 sm:p-5 space-y-4"
              >
                {/* Oxirgi buyurtmani bir bosishda savatga qaytarish */}
                {lastOrder && (
                  <div className="flex items-center gap-2.5 sm:gap-3 bg-white border-2 border-dashed border-[#C8102E]/60 rounded-2xl p-2.5 sm:p-3">
                    <div className="w-9 h-9 rounded-xl bg-red-50 text-[#C8102E] flex items-center justify-center shrink-0">
                      <RefreshCw className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-neutral-900 truncate">Oxirgi buyurtmani takrorlash</div>
                      <div className="text-[11px] text-neutral-500 font-medium truncate">
                        {lastOrder.createdAt
                          ? new Date(lastOrder.createdAt).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' · '
                          : ''}
                        {lastOrder.items?.length || 0} ta mahsulot
                      </div>
                    </div>
                    <motion.button
                      whileTap={{ scale: 0.95 }}
                      type="button"
                      onClick={() => handleReorder(lastOrder)}
                      className="min-h-[38px] sm:min-h-[40px] px-3 sm:px-3.5 bg-[#C8102E] hover:bg-[#A50D26] text-white text-xs font-bold rounded-xl shrink-0 cursor-pointer"
                    >
                      Savatga
                    </motion.button>
                  </div>
                )}

                {/* Quick Phone + Search Controls */}
                {/* Qidiruv + skaner (telefon raqami endi faqat Savat/Profilda so'raladi) */}
                <div>
                  <div className="relative flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0 flex items-center">
                      <Search className="w-4 h-4 absolute left-3.5 text-neutral-400 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Mahsulot nomi, shtrix-kod yoki QR..."
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          if (scanFeedback) setScanFeedback(null);
                        }}
                        className="w-full min-h-[44px] bg-white text-xs font-medium text-neutral-900 pl-9 pr-9 py-2 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#C8102E] transition-colors"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setScanFeedback(null);
                          }}
                          className="absolute right-2 p-1.5 text-neutral-400 hover:text-neutral-800 rounded-lg cursor-pointer"
                          aria-label="Qidiruvni tozalash"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <motion.button
                      whileTap={{ scale: 0.94 }}
                      type="button"
                      onClick={() => setIsQrScannerOpen(true)}
                      className="min-h-[44px] min-w-[44px] px-3 bg-[#1E1E1E] hover:bg-[#C8102E] text-white rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold transition-colors shrink-0 cursor-pointer shadow-xs"
                      title="QR kod / shtrix-kodni skanerlash"
                      aria-label="QR kod skanerlash"
                    >
                      <QrCode className="w-4 h-4" />
                      <span className="hidden xs:inline">QR</span>
                    </motion.button>
                  </div>
                </div>

                {scanFeedback && (
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="break-words leading-snug">{scanFeedback}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setScanFeedback(null)}
                      className="p-1 text-amber-700 hover:text-amber-950 shrink-0 cursor-pointer"
                      aria-label="Yopish"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Filtr: yumaloq, o'zi sekin aylanib turadigan qatorlar (bosilganda to'xtaydi) */}
                {(() => {
                  const firstImageOf = (list: Product[]) => {
                    const withImg = list.find((p) => getAutoProductImage(p));
                    return withImg ? getAutoProductImage(withImg) : '';
                  };
                  const productsOfBrand = (b: PartnerBrand) => {
                    const ids = new Set(b.categoryIds || []);
                    const bn = b.name.trim().toLowerCase();
                    return availableProducts.filter((p) =>
                      ids.size > 0 ? ids.has(p.categoryId) : Boolean(p.brand && p.brand.toLowerCase().includes(bn))
                    );
                  };
                  const topBrands = partnerBrands.filter((b) => b.active !== false);
                  // Семичка kategoriyasi doim TOP qatorining boshida turadi (egasining talabi)
                  const isSemichka = (c: Category) => /сем[еи]чк|semi?chk|semechk/i.test(`${c.nameUz || ''} ${c.nameRu || ''}`);
                  const semichkaCats = visibleCategories.filter(isSemichka);
                  const topCats = visibleCategories.filter((c) => c.isTop && !isSemichka(c));
                  const otherCats = visibleCategories.filter((c) => !c.isTop && !isSemichka(c));
                  const catImg = (c: Category) =>
                    c.imageUrl || firstImageOf(brandScopedProducts.filter((p) => p.categoryId === c.id));
                  const circle = (opts: {
                    key: string;
                    label: string;
                    img?: string;
                    active: boolean;
                    top?: boolean;
                    emoji?: string;
                    onClick: () => void;
                  }) => (
                    <button
                      key={opts.key}
                      type="button"
                      onClick={opts.onClick}
                      className="w-[62px] min-[375px]:w-[68px] shrink-0 flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <span
                        className={`relative w-[54px] h-[54px] min-[375px]:w-[60px] min-[375px]:h-[60px] rounded-full bg-white flex items-center justify-center overflow-hidden border-2 transition-colors ${
                          opts.active ? 'border-[#C8102E] ring-2 ring-[#C8102E]/25' : opts.top ? 'border-amber-400' : 'border-neutral-200'
                        }`}
                      >
                        {opts.img ? (
                          <img src={opts.img} alt="" referrerPolicy="no-referrer" className="w-full h-full object-contain p-1.5" />
                        ) : opts.emoji ? (
                          <span className="text-2xl">{opts.emoji}</span>
                        ) : (
                          <span className="text-sm font-black text-neutral-700">{opts.label.slice(0, 2).toUpperCase()}</span>
                        )}
                      </span>
                      {opts.top && (
                        <span className="-mt-3 relative z-10 bg-amber-400 text-amber-950 text-[8px] font-black px-1.5 rounded-full border border-white leading-[14px]">
                          ★ TOP
                        </span>
                      )}
                      <span
                        className={`text-[10px] leading-tight text-center line-clamp-2 font-bold ${
                          opts.active ? 'text-[#C8102E]' : 'text-neutral-800'
                        }`}
                      >
                        {opts.label}
                      </span>
                    </button>
                  );
                  const isAll = selectedCategory === 'all' && !selectedBrandId && !selectedDiscountRuleId;
                  return (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-xs font-extrabold text-neutral-900">⭐ TOP kategoriyalar</span>
                        {!isAll && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBrandId(null);
                              setSelectedCategory('all');
                              setSelectedDiscountRuleId(null);
                            }}
                            className="text-[11px] font-bold text-[#C8102E] cursor-pointer"
                          >
                            Hammasi ({availableProducts.length})
                          </button>
                        )}
                      </div>
                      <AutoScrollRow>
                        {circle({
                          key: 'all',
                          label: `Hammasi`,
                          emoji: '🛒',
                          active: isAll,
                          onClick: () => {
                            setSelectedBrandId(null);
                            setSelectedCategory('all');
                            setSelectedDiscountRuleId(null);
                            setSearchQuery('');
                          },
                        })}
                        {semichkaCats.map((c) =>
                          circle({
                            key: 'sc_' + c.id,
                            label: c.nameUz,
                            img: catImg(c),
                            top: true,
                            active: !selectedDiscountRuleId && selectedCategory === c.id,
                            onClick: () => {
                              setSelectedDiscountRuleId(null);
                              setSelectedCategory(selectedCategory === c.id ? 'all' : c.id);
                            },
                          })
                        )}
                        {hasPromoProducts &&
                          circle({
                            key: 'promo',
                            label: 'Aksiya',
                            emoji: '🔥',
                            active: !selectedDiscountRuleId && selectedCategory === 'promo',
                            onClick: () => {
                              setSelectedDiscountRuleId(null);
                              setSelectedCategory(selectedCategory === 'promo' ? 'all' : 'promo');
                            },
                          })}
                        {topBrands.map((b) =>
                          circle({
                            key: 'b_' + b.id,
                            label: b.name,
                            img: b.logoUrl || firstImageOf(productsOfBrand(b)),
                            top: true,
                            active: !selectedDiscountRuleId && selectedBrandId === b.id,
                            onClick: () => {
                              setSelectedDiscountRuleId(null);
                              setSelectedBrandId(selectedBrandId === b.id ? null : b.id);
                              setSelectedCategory('all');
                              setSearchQuery('');
                            },
                          })
                        )}
                        {topCats.map((c) =>
                          circle({
                            key: 'tc_' + c.id,
                            label: c.nameUz,
                            img: catImg(c),
                            top: true,
                            active: !selectedDiscountRuleId && selectedCategory === c.id,
                            onClick: () => {
                              setSelectedDiscountRuleId(null);
                              setSelectedCategory(selectedCategory === c.id ? 'all' : c.id);
                            },
                          })
                        )}
                      </AutoScrollRow>

                      <TopDiscountsSection
                        rules={activeQtyRules}
                        promotions={activePromotions}
                        categories={categories}
                        qtyDisc={qtyDisc}
                        selectedRuleId={selectedDiscountRuleId}
                        onSelectRule={(id) => openDiscountRuleInCatalog(id, true)}
                        onOpenAll={() => setIsAllDiscountsOpen(true)}
                        onApplyPromoCode={handleSelectPromoFromBanner}
                      />

                      {otherCats.length > 0 && (
                        <>
                          <div className="text-xs font-extrabold text-neutral-900 px-0.5 pt-1">Kategoriyalar</div>
                          <AutoScrollRow>
                            {otherCats.map((c) =>
                              circle({
                                key: 'c_' + c.id,
                                label: c.nameUz,
                                img: catImg(c),
                                active: !selectedDiscountRuleId && selectedCategory === c.id,
                                onClick: () => {
                                  setSelectedDiscountRuleId(null);
                                  setSelectedCategory(selectedCategory === c.id ? 'all' : c.id);
                                },
                              })
                            )}
                          </AutoScrollRow>
                        </>
                      )}
                    </div>
                  );
                })()}

                {(selectedDiscountRule || selectedCategory !== 'all' || selectedBrand) && (
                  <div className="space-y-2 pt-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDiscountRuleId(null);
                          setSelectedCategory('all');
                          setSelectedBrandId(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-[#C8102E] hover:text-[#9E0B22] min-h-[32px] -ml-1 px-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Hammasi</span>
                      </button>
                      <span className="text-[11px] font-bold text-neutral-400 tabular-nums">
                        {filteredProducts.length} ta mahsulot
                      </span>
                    </div>
                    <h2 className="text-lg font-black text-neutral-950 tracking-tight leading-tight flex items-center gap-2">
                      {selectedDiscountRule && <Gift className="w-4 h-4 text-[#C8102E] shrink-0" />}
                      <span className="truncate">
                        {selectedDiscountRule
                          ? selectedDiscountRule.title
                          : selectedCategory === 'promo'
                            ? 'Aksiya va chegirmalar'
                            : selectedCategory !== 'all'
                              ? categories.find((c) => c.id === selectedCategory)?.nameUz || 'Kategoriya'
                              : selectedBrand?.name || ''}
                      </span>
                    </h2>
                    <CategoryDiscountBanner
                      rules={contextualDiscountRules}
                      qtyDisc={qtyDisc}
                      allProducts={availableProducts}
                      scopeNoun={
                        selectedDiscountRule
                          ? getRuleScopeNoun(selectedDiscountRule)
                          : selectedCategory !== 'all' && selectedCategory !== 'promo'
                            ? categories
                                .find((c) => c.id === selectedCategory)
                                ?.nameUz?.replace(/\(.*?\)/g, '')
                                .trim()
                                .toLowerCase()
                            : selectedBrand?.name?.trim()
                      }
                    />
                  </div>
                )}

                {loadError && (
                  <div className="bg-red-50 border border-red-200 text-red-800 p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#C8102E] shrink-0" />
                    <span>{loadError}</span>
                  </div>
                )}

                {/* Products Grid */}
                {isLoadingCatalog ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                    {[1, 2, 3, 4, 5, 6].map((idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-neutral-200 rounded-2xl p-3 space-y-3 animate-pulse"
                      >
                        <div className="aspect-[4/3] rounded-xl bg-neutral-100" />
                        <div className="h-3 bg-neutral-100 rounded w-3/4" />
                        <div className="h-3 bg-neutral-100 rounded w-1/2" />
                        <div className="h-10 bg-neutral-100 rounded-xl" />
                      </div>
                    ))}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center space-y-2.5">
                    <Package className="w-10 h-10 text-neutral-300 mx-auto" />
                    <p className="font-bold text-neutral-900 text-sm">
                      {availableProducts.length === 0
                        ? "Hozircha sotuvda mavjud mahsulotlar yo'q"
                        : "Qidiruv bo'yicha mahsulot topilmadi"}
                    </p>
                    <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                      {availableProducts.length === 0
                        ? "Omborda qoldig'i bor faol mahsulotlar paydo bo'lishi bilan shu yerda ko'rinadi."
                        : "Boshqa kalit so'z, kategoriya yoki QR skanerdan foydalaning."}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                  {productGroups.map((group) => (
                  <section key={group.id} className="space-y-2.5">
                    {group.title && (
                      <div className="flex items-center gap-2 pt-1">
                        <h3 className="text-sm font-extrabold text-neutral-900">{group.title}</h3>
                        <span className="text-[11px] font-bold text-neutral-400 tabular-nums">{group.items.length}</span>
                        <div className="flex-1 h-px bg-neutral-200" />
                      </div>
                    )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {group.items.map((p, index) => {
                      const qtyInCart = getItemQtyInCart(p.id);
                      const stock = getTotalStock(p, selectedBranch?.id);
                      const isOutOfStock = stock <= 0;
                      const hasVariants = (p.sizes && p.sizes.length > 0) || (p.colors && p.colors.length > 0);
                      const imgSrc = failedImages[p.id] ? '' : getAutoProductImage(p);

                      return (
                        <motion.div
                          key={p.id}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.22,
                            delay: Math.min(index * 0.02, 0.24),
                            ease: EASE_OUT_EXPO,
                          }}
                          className={`min-w-0 bg-white border rounded-2xl p-2 sm:p-3 flex flex-col justify-between relative group transition-all duration-200 ${
                            isOutOfStock
                              ? 'opacity-75 bg-neutral-50 border-neutral-200/90'
                              : p.isPopular
                                ? 'border-amber-400/90 shadow-xs hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-md'
                                : 'border-neutral-200/90 hover:-translate-y-0.5 hover:border-red-500/60 hover:shadow-md'
                          }`}
                        >
                          {(() => {
                            const eff = effectiveUnitPrice(p);
                            const hasPriceDrop = eff < Number(p.price) && Number(p.price) > 0;
                            const dropPct = hasPriceDrop ? Math.round(((Number(p.price) - eff) / Number(p.price)) * 100) : 0;
                            const showTopBadge = (p.isPromotional || hasPriceDrop) && !isOutOfStock;
                            return (
                              <>
                                {showTopBadge && (
                                  <span className="absolute top-3 left-3 bg-[#C8102E] text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-md z-10 tracking-wide tabular-nums">
                                    {hasPriceDrop && dropPct > 0 ? `−${dropPct}%` : 'AKSIYA'}
                                  </span>
                                )}
                                {p.isPopular && !isOutOfStock && (
                                  <span className={`absolute ${showTopBadge ? 'top-9' : 'top-3'} left-3 bg-amber-400 text-amber-950 text-[10px] font-black px-1.5 py-0.5 rounded-md z-10 tracking-wide shadow-sm`}>
                                    ★ TOP
                                  </span>
                                )}
                              </>
                            );
                          })()}

                          {isOutOfStock && (
                            <span className="absolute top-3 left-3 bg-neutral-900 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-md z-10">
                              TUGAGAN
                            </span>
                          )}

                          <div
                            className="cursor-pointer"
                            onClick={() => {
                              setSelectedProductModal(p);
                              setModalSize(p.sizes && p.sizes.length > 0 ? p.sizes[0] : '');
                              setModalColor(p.colors && p.colors.length > 0 ? p.colors[0] : '');
                            }}
                          >
                            <div className="w-full aspect-[4/3] rounded-xl overflow-hidden mb-2.5 bg-[#F7F8FA] relative border border-neutral-100 flex items-center justify-center p-2">
                              {imgSrc ? (
                                <img
                                  src={imgSrc}
                                  alt={p.nameUz}
                                  referrerPolicy="no-referrer"
                                  onError={() => setFailedImages((prev) => ({ ...prev, [p.id]: true }))}
                                  className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                                />
                              ) : (
                                <Package className="w-10 h-10 text-neutral-300" />
                              )}
                            </div>

                            {p.brand && (
                              <div className="text-[10px] text-neutral-500 font-bold uppercase tracking-wide truncate mb-0.5">
                                {p.brand}
                              </div>
                            )}

                            <h3 className="text-xs sm:text-[13px] font-bold text-neutral-900 line-clamp-2 leading-snug min-h-[2.2rem] mb-1">
                              {p.nameUz}
                            </h3>

                            <div className={`text-[10.5px] min-[375px]:text-[11px] font-bold tabular-nums mb-1.5 flex items-center gap-1 min-w-0 ${stock <= 10 ? 'text-amber-600' : 'text-emerald-600'}`}>
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${stock <= 10 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                              <span className="truncate">{stock <= 10 ? `Kam qoldi · ${stock} ${p.unit || 'dona'}` : 'Omborda bor'}</span>
                            </div>
                            {(() => {
                              const qr = qtyRuleForProduct(p);
                              if (!qr) return null;
                              const isInfo = getQtyRuleType(qr) === 'info';
                              const headline = formatQtyRuleHeadline(qr);
                              const appliedHint = qtyInCart > 0 ? qtyDisc.applied.find((a) => a.ruleId === qr.id) : undefined;
                              const pendingHint = qtyInCart > 0 ? qtyDisc.pending.find((pe) => pe.ruleId === qr.id) : undefined;
                              return (
                                <div className="space-y-0.5 mb-1">
                                  <div className="text-[10.5px] font-extrabold text-[#C8102E] leading-tight truncate tabular-nums">
                                    {isInfo ? `• ${qr.title}` : `• ${formatQtyThreshold(qr)} dan ${headline}`}
                                  </div>
                                  {appliedHint && (
                                    <div className="text-[10px] font-extrabold text-emerald-700 leading-tight truncate tabular-nums">
                                      ✓ {headline} qo&apos;llandi
                                    </div>
                                  )}
                                  {pendingHint && (
                                    <div className="text-[10px] font-extrabold text-amber-700 leading-tight truncate tabular-nums">
                                      Yana{' '}
                                      {pendingHint.basis === 'amount'
                                        ? `${formatUzs(Math.ceil(pendingHint.missing))} so'm`
                                        : `${Math.round(pendingHint.missing * 100) / 100} ${pendingHint.unitLabel}`}{' '}
                                      kam
                                      {pendingHint.estimatedSavings > 0
                                        ? ` · ~${formatUzs(pendingHint.estimatedSavings)} foyda`
                                        : ''}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="mt-auto pt-2 border-t border-neutral-100">
                            <div className="mb-2 leading-tight">
                              {!(Number(p.price) > 0) ? (
                                <div className="text-xs font-extrabold text-amber-700 leading-tight py-1">
                                  Narx yangilanmoqda
                                </div>
                              ) : (
                                <>
                                  {effectiveUnitPrice(p) < Number(p.price) && (
                                    <div className="text-[10.5px] text-neutral-400 line-through font-semibold tabular-nums">
                                      {formatUzs(p.price)} so&apos;m
                                    </div>
                                  )}
                                  <div className="text-[13.5px] min-[375px]:text-[15px] font-extrabold text-neutral-950 tabular-nums whitespace-nowrap truncate">
                                    {formatUzs(effectiveUnitPrice(p))} <span className="text-[10.5px] min-[375px]:text-[11px] font-bold">so&apos;m</span>
                                  </div>
                                  <div className="text-[10px] text-neutral-500 font-medium">1 {p.unit || 'dona'} uchun</div>
                                </>
                              )}
                            </div>

                            {isOutOfStock ? (
                              <button
                                disabled
                                className="w-full min-h-[40px] bg-neutral-100 text-neutral-500 font-bold py-2 rounded-xl text-xs flex items-center justify-center cursor-not-allowed border border-neutral-200"
                              >
                                Tugagan (0 {p.unit || 'dona'})
                              </button>
                            ) : !(Number(p.price) > 0) ? (
                              <button
                                disabled
                                className="w-full min-h-[40px] bg-amber-50 text-amber-700 font-bold py-2 rounded-xl text-xs flex items-center justify-center cursor-not-allowed border border-amber-200"
                              >
                                Narx kutilmoqda
                              </button>
                            ) : qtyInCart === 0 ? (
                              <motion.button
                                whileTap={{ scale: 0.96 }}
                                onClick={() => {
                                  if (hasVariants) {
                                    setSelectedProductModal(p);
                                    setModalSize(p.sizes && p.sizes.length > 0 ? p.sizes[0] : '');
                                    setModalColor(p.colors && p.colors.length > 0 ? p.colors[0] : '');
                                  } else {
                                    addToCart(p);
                                  }
                                }}
                                className="w-full min-h-[40px] bg-[#1E1E1E] hover:bg-[#C8102E] text-white font-bold py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Plus className="w-4 h-4 stroke-[2.5]" />
                                <span>{hasVariants ? 'Tanlash' : 'Savatga'}</span>
                              </motion.button>
                            ) : (
                              <div className="flex items-center justify-between bg-neutral-100 p-1 rounded-xl border border-neutral-200 min-h-[40px]">
                                <motion.button
                                  whileTap={{ scale: 0.88 }}
                                  onClick={() =>
                                    updateCartQty(
                                      p.id,
                                      -1,
                                      cart.find((i) => i.product.id === p.id)?.selectedSize,
                                      cart.find((i) => i.product.id === p.id)?.selectedColor
                                    )
                                  }
                                  className="w-7 h-7 min-[375px]:w-8 min-[375px]:h-8 shrink-0 bg-white text-neutral-800 rounded-lg flex items-center justify-center font-bold text-sm border border-neutral-200 hover:text-[#C8102E] cursor-pointer"
                                  aria-label="Kamaytirish"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </motion.button>
                                <motion.span
                                  key={qtyInCart}
                                  initial={{ scale: 0.75, opacity: 0.5 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                                  className="text-xs font-black text-neutral-900 tabular-nums"
                                >
                                  {qtyInCart}
                                </motion.span>
                                <motion.button
                                  whileTap={{ scale: 0.88 }}
                                  onClick={() => addToCart(p)}
                                  className="w-7 h-7 min-[375px]:w-8 min-[375px]:h-8 shrink-0 bg-[#C8102E] text-white rounded-lg flex items-center justify-center font-bold text-sm hover:bg-[#A50D26] cursor-pointer"
                                  aria-label="Ko'paytirish"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </motion.button>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                  </section>
                  ))}
                  </div>
                )}
              </motion.div>
            )}

            {/* TAB 2: CART & CHECKOUT */}
            {activeTab === 'cart' && (
              <motion.div
                key="tab-cart"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="p-3 sm:p-5 max-w-2xl mx-auto space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-200">
                  <h2 className="font-extrabold text-sm sm:text-base text-neutral-900 flex items-center gap-2 min-w-0">
                    <ShoppingBag className="w-5 h-5 text-[#C8102E] shrink-0" />
                    <span className="truncate">Savat va Rasmiylashtirish</span>
                  </h2>
                  {cart.length > 0 && (
                    <button
                      onClick={() => setCart([])}
                      className="min-h-[38px] px-2.5 text-xs text-[#C8102E] hover:bg-red-50 rounded-xl flex items-center gap-1 font-bold transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Tozalash</span>
                    </button>
                  )}
                </div>

                {cart.length === 0 ? (
                  <div className="bg-white border border-neutral-200 rounded-2xl text-center py-12 px-6 space-y-3">
                    <div className="w-16 h-16 bg-neutral-100 text-neutral-700 rounded-full flex items-center justify-center mx-auto">
                      <ShoppingBag className="w-8 h-8" />
                    </div>
                    <p className="text-neutral-600 text-xs font-medium">Savatchangiz bo&apos;sh</p>
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setActiveTab('catalog')}
                      className="min-h-[44px] bg-[#C8102E] hover:bg-[#A50D26] text-white font-bold px-6 py-2.5 rounded-xl text-xs transition-colors cursor-pointer"
                    >
                      Katalogga o&apos;tish
                    </motion.button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold text-neutral-700">Tanlangan mahsulotlar:</h3>
                      {(() => {
                        const sortedCart = [...cart].sort(
                          (a, b) =>
                            (categoryOrder.get(a.product.categoryId) ?? 9999) -
                              (categoryOrder.get(b.product.categoryId) ?? 9999) ||
                            a.product.nameUz.localeCompare(b.product.nameUz)
                        );
                        const bannersByIndex = new Map<
                          number,
                          { applied: QtyDiscountApplied[]; pending: QtyDiscountPending[] }
                        >();
                        const orphanApplied: QtyDiscountApplied[] = [];
                        const orphanPending: QtyDiscountPending[] = [];

                        const pushToLastMatch = (
                          productIds: string[],
                          cb: (bucket: { applied: QtyDiscountApplied[]; pending: QtyDiscountPending[] }) => void,
                          onMiss: () => void
                        ) => {
                          let lastIdx = -1;
                          sortedCart.forEach((ci, idx) => {
                            if (productIds.includes(ci.product.id)) lastIdx = idx;
                          });
                          if (lastIdx === -1) {
                            onMiss();
                            return;
                          }
                          if (!bannersByIndex.has(lastIdx)) {
                            bannersByIndex.set(lastIdx, { applied: [], pending: [] });
                          }
                          cb(bannersByIndex.get(lastIdx)!);
                        };

                        qtyDisc.applied.forEach((a) =>
                          pushToLastMatch(
                            a.matchingProductIds,
                            (b) => b.applied.push(a),
                            () => orphanApplied.push(a)
                          )
                        );
                        qtyDisc.pending.forEach((pe) =>
                          pushToLastMatch(
                            pe.matchingProductIds,
                            (b) => b.pending.push(pe),
                            () => orphanPending.push(pe)
                          )
                        );

                        const renderPendingBanner = (pe: QtyDiscountPending) => {
                          const matchingLines = sortedCart.filter((ci) => pe.matchingProductIds.includes(ci.product.id));
                          let quickAddQty: number | undefined;
                          let quickAddLabel: string | undefined;
                          let onQuickAdd: (() => void) | undefined;
                          if (matchingLines.length === 1) {
                            const single = matchingLines[0];
                            const uPrice = effectiveUnitPrice(single.product);
                            const needed =
                              pe.basis === 'amount'
                                ? uPrice > 0
                                  ? Math.ceil(pe.missing / uPrice)
                                  : 0
                                : Math.ceil(pe.missing);
                            const stock = getTotalStock(single.product, selectedBranch?.id);
                            if (needed >= 1 && needed <= 500 && single.quantity + needed <= stock) {
                              quickAddQty = needed;
                              quickAddLabel =
                                pe.basis === 'amount'
                                  ? `${needed} ${single.product.unit || 'dona'}`
                                  : `${needed} ${pe.unitLabel || single.product.unit || 'dona'}`;
                              onQuickAdd = () =>
                                updateCartQty(single.product.id, needed, single.selectedSize, single.selectedColor);
                            }
                          }
                          return (
                            <CartPendingDiscountBanner
                              key={`pending-${pe.ruleId}`}
                              pending={pe}
                              quickAddQty={quickAddQty}
                              quickAddLabel={quickAddLabel}
                              onQuickAdd={onQuickAdd}
                              onBrowseRule={(ruleId) => openDiscountRuleInCatalog(ruleId, false)}
                            />
                          );
                        };

                        return (
                          <div className="space-y-2">
                            <AnimatePresence>
                              {sortedCart.map((item, idx) => {
                                const imgSrc = failedImages[item.product.id] ? '' : getAutoProductImage(item.product);
                                const uPrice = effectiveUnitPrice(item.product);
                                const bucket = bannersByIndex.get(idx);
                                return (
                                  <motion.div
                                    layout
                                    key={`${item.product.id}_${item.selectedSize || ''}_${item.selectedColor || ''}_${idx}`}
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    transition={{ duration: 0.16 }}
                                    className="space-y-2"
                                  >
                                    <div className="bg-white p-2.5 sm:p-3 rounded-2xl border border-neutral-200 flex items-center justify-between gap-2 sm:gap-3 min-w-0">
                                      {imgSrc ? (
                                        <img
                                          src={imgSrc}
                                          alt={item.product.nameUz}
                                          referrerPolicy="no-referrer"
                                          onError={() =>
                                            setFailedImages((prev) => ({ ...prev, [item.product.id]: true }))
                                          }
                                          className="w-11 h-11 sm:w-12 sm:h-12 object-contain p-1 rounded-xl bg-neutral-50 shrink-0 border border-neutral-200"
                                        />
                                      ) : (
                                        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-center text-neutral-300 shrink-0">
                                          <Package className="w-6 h-6" />
                                        </div>
                                      )}
                                      <div className="flex-1 min-w-0">
                                        <h4 className="text-xs font-bold text-neutral-900 line-clamp-2 leading-snug break-words">
                                          {item.product.nameUz}
                                        </h4>
                                        <div className="text-[10px] text-neutral-500 font-semibold truncate">
                                          {item.quantity} {item.product.unit || 'dona'} ·{' '}
                                          {categories.find((c) => c.id === item.product.categoryId)?.nameUz || 'Boshqa'}
                                        </div>
                                        {(item.selectedSize || item.selectedColor) && (
                                          <div className="text-[11px] text-neutral-500 truncate">
                                            {[item.selectedSize, item.selectedColor].filter(Boolean).join(' · ')}
                                          </div>
                                        )}
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                                          <p className="text-xs text-[#C8102E] font-extrabold font-mono tabular-nums whitespace-nowrap">
                                            {formatUzs(uPrice * item.quantity)} so&apos;m
                                          </p>
                                          {uPrice < Number(item.product.price) && (
                                            <span className="text-[10px] text-neutral-400 line-through tabular-nums whitespace-nowrap">
                                              {formatUzs(Number(item.product.price) * item.quantity)}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1 sm:gap-2 bg-neutral-100 p-1 rounded-xl border border-neutral-200 shrink-0">
                                        <button
                                          onClick={() =>
                                            updateCartQty(item.product.id, -1, item.selectedSize, item.selectedColor)
                                          }
                                          className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 bg-white rounded-lg flex items-center justify-center text-neutral-700 hover:text-[#C8102E] border border-neutral-200 cursor-pointer"
                                          aria-label="Kamaytirish"
                                        >
                                          <Minus className="w-3.5 h-3.5" />
                                        </button>
                                        <span className="text-xs font-bold text-neutral-900 min-w-[20px] text-center tabular-nums">
                                          {item.quantity}
                                        </span>
                                        <button
                                          onClick={() => addToCart(item.product, item.selectedSize, item.selectedColor)}
                                          className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 bg-[#C8102E] text-white rounded-lg flex items-center justify-center hover:bg-[#A50D26] cursor-pointer"
                                          aria-label="Ko'paytirish"
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                    {bucket?.applied.map((a) => (
                                      <CartAppliedDiscountBanner key={`applied-${a.ruleId}`} applied={a} />
                                    ))}
                                    {bucket?.pending.map(renderPendingBanner)}
                                  </motion.div>
                                );
                              })}
                            </AnimatePresence>
                            {orphanApplied.map((a) => (
                              <CartAppliedDiscountBanner key={`applied-${a.ruleId}`} applied={a} />
                            ))}
                            {orphanPending.map(renderPendingBanner)}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Delivery Details & Real GPS */}
                    <div className="bg-white p-4 rounded-2xl border border-neutral-200 space-y-3.5">
                      {deliveryCompact ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-extrabold text-neutral-500 uppercase tracking-wide">Yetkazib berish</span>
                            <button
                              type="button"
                              onClick={() => setIsEditingDelivery(true)}
                              className="text-xs font-bold text-[#C8102E] hover:underline cursor-pointer"
                            >
                              O&apos;zgartirish
                            </button>
                          </div>
                          <div className="text-sm font-extrabold text-neutral-900 leading-snug">
                            {customerName}
                            {deliveryAddress ? <span className="font-semibold"> · {deliveryAddress}</span> : null}
                          </div>
                          <div className="text-[11px] text-neutral-500 font-medium flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                            <span className="truncate">
                              {gpsLocation ? 'Saqlangan joylashuv' : 'Joylashuv belgilanmagan'} · {customerPhone}
                            </span>
                          </div>
                        </div>
                      ) : (
                      <>
                      <div className="bg-neutral-50 p-3 rounded-2xl border border-neutral-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-neutral-900 flex items-center gap-1.5">
                            <MapPin className="w-4 h-4 text-[#C8102E]" />
                            <span>Do&apos;kon Geolokatsiyasi (GPS)</span>
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              systemSettings.isGeolocationRequiredForClient ? 'text-[#C8102E]' : 'text-neutral-500'
                            }`}
                          >
                            {systemSettings.isGeolocationRequiredForClient ? 'Majburiy' : 'Ixtiyoriy'}
                          </span>
                        </div>

                        {gpsLocation ? (
                          <div className="bg-emerald-50 border border-emerald-300 p-2.5 rounded-xl flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                              <div>
                                <div className="text-xs font-bold text-emerald-950">Geolokatsiya aniqlandi</div>
                                <div className="text-[11px] font-mono text-emerald-800 tabular-nums">
                                  {gpsLocation.lat}, {gpsLocation.lng}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleGetGpsLocation}
                              className="text-xs font-bold text-emerald-800 underline hover:text-emerald-950 min-h-[36px] px-2 cursor-pointer"
                            >
                              Yangilash
                            </button>
                          </div>
                        ) : (
                          <motion.button
                            whileTap={{ scale: 0.98 }}
                            type="button"
                            onClick={handleGetGpsLocation}
                            disabled={isGettingGps}
                            className="w-full min-h-[44px] bg-[#1E1E1E] hover:bg-neutral-800 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <MapPin className="w-4 h-4 text-red-500" />
                            <span>{isGettingGps ? 'Aniqlanmoqda...' : 'Mening Joylashuvimni Aniqlash (GPS)'}</span>
                          </motion.button>
                        )}

                        {gpsNotice && (
                          <div className="space-y-2">
                            <p className="text-[11px] font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-2.5 py-2 leading-relaxed">
                              {gpsNotice}
                            </p>
                            <div className="bg-white border border-neutral-200 rounded-xl p-2.5 space-y-1.5">
                              <label className="text-[11px] font-bold text-neutral-700 block">
                                Yoki xarita havolasi / koordinata kiriting:
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={manualLocationLink}
                                  onChange={(e) => setManualLocationLink(e.target.value)}
                                  placeholder="Google/Apple/Yandex Maps havola yoki 41.00, 71.67"
                                  className="flex-1 min-w-0 bg-neutral-50 border border-neutral-300 rounded-lg px-2.5 py-2 text-[11px] font-medium text-neutral-900 focus:outline-none focus:border-[#C8102E]"
                                />
                                <button
                                  type="button"
                                  onClick={handleApplyManualLocationLink}
                                  className="bg-[#1E1E1E] hover:bg-neutral-800 text-white text-[11px] font-bold px-3 py-2 rounded-lg shrink-0 min-h-[36px] cursor-pointer"
                                >
                                  Saqlash
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">
                          Do&apos;kon / Mijoz nomi:
                        </label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => {
                            setCustomerName(e.target.value);
                            localStorage.setItem('tg_user_name', e.target.value);
                          }}
                          placeholder="Do'kon nomi yoki ismingiz"
                          className="w-full bg-neutral-50 text-xs text-neutral-900 p-3 rounded-xl border border-neutral-300 focus:outline-none focus:border-[#C8102E] font-bold"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">
                          Telefon raqamingiz (*):
                        </label>
                        <input
                          type="text"
                          required
                          value={customerPhone}
                          onChange={(e) => {
                            setCustomerPhone(e.target.value);
                            localStorage.setItem('tg_user_phone', e.target.value);
                          }}
                          placeholder="+998 90 ..."
                          className="w-full bg-neutral-50 text-xs text-neutral-900 p-3 rounded-xl border border-neutral-300 focus:outline-none focus:border-[#C8102E] font-mono font-bold tabular-nums"
                        />
                        {!customerPhone.trim() && (
                          <button
                            type="button"
                            onClick={requestTelegramPhone}
                            className="mt-1.5 w-full min-h-[42px] bg-[#1E1E1E] hover:bg-neutral-800 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Smartphone className="w-4 h-4" />
                            <span>Telegram raqamimni ulashish</span>
                          </button>
                        )}
                        {contactNotice && <p className="text-[11px] text-neutral-600 mt-1">{contactNotice}</p>}
                      </div>

                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">
                          Do&apos;kon manzili (*):
                        </label>
                        <input
                          type="text"
                          required
                          value={deliveryAddress}
                          onChange={(e) => {
                            setDeliveryAddress(e.target.value);
                            localStorage.setItem('tg_user_address', e.target.value);
                          }}
                          placeholder="Shahar/tuman, ko'cha, mo'ljal"
                          className="w-full bg-neutral-50 text-xs text-neutral-900 p-3 rounded-xl border border-neutral-300 focus:outline-none focus:border-[#C8102E] font-medium"
                        />
                      </div>
                      {deliveryReady && (
                        <button
                          type="button"
                          onClick={() => setIsEditingDelivery(false)}
                          className="w-full min-h-[40px] bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-bold rounded-xl cursor-pointer"
                        >
                          Saqlash
                        </button>
                      )}
                      </>
                      )}

                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">To&apos;lov usuli:</label>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { id: 'cash', label: 'Naqd' },
                            { id: 'click', label: 'Karta / Click' },
                            { id: 'bank_transfer', label: 'Perexod' },
                          ].map((pm) => (
                            <button
                              key={pm.id}
                              type="button"
                              onClick={() => setPaymentMethod(pm.id as PaymentMethod)}
                              className={`py-2 min-h-[42px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                paymentMethod === pm.id
                                  ? 'bg-[#C8102E] text-white border-[#C8102E]'
                                  : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-neutral-300'
                              }`}
                            >
                              {pm.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">Izoh (Ixtiyoriy):</label>
                        <input
                          type="text"
                          value={orderComment}
                          onChange={(e) => setOrderComment(e.target.value)}
                          placeholder="Qo'shimcha ma'lumot..."
                          className="w-full bg-neutral-50 text-xs text-neutral-900 p-2.5 rounded-xl border border-neutral-300 focus:outline-none focus:border-[#C8102E]"
                        />
                      </div>
                    </div>

                    {minOrderAmount > 0 && finalCartTotal < minOrderAmount && (
                      <div className="bg-amber-50 border border-amber-300 text-amber-900 p-3 rounded-2xl text-xs font-bold space-y-2">
                        <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>
                            Minimal buyurtma {minOrderAmount.toLocaleString('ru-RU')} so&apos;m — yana{' '}
                            {(minOrderAmount - finalCartTotal).toLocaleString('ru-RU')} so&apos;m qo&apos;shing
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-amber-200 overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.round((finalCartTotal / minOrderAmount) * 100))}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {(activePromotions.length > 0 || Boolean(promoCode)) && (
                      <div className="space-y-1.5">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={promoCode}
                            onChange={(e) => setPromoCode(e.target.value)}
                            placeholder="Promo-kod kiriting..."
                            className="flex-1 bg-white text-xs text-neutral-900 px-3 py-2.5 min-h-[44px] rounded-xl border border-neutral-200 uppercase font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => applyPromo()}
                            className="min-h-[44px] bg-neutral-900 hover:bg-neutral-800 text-white font-bold px-4 py-2 rounded-xl text-xs cursor-pointer"
                          >
                            Qo&apos;llash
                          </button>
                        </div>
                        {promoFeedback && (
                          <p
                            className={`text-[11px] font-semibold px-1 leading-snug ${
                              appliedPromoCode && discountAmount > 0 ? 'text-emerald-700' : 'text-amber-800'
                            }`}
                          >
                            {promoFeedback}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="bg-white p-4 rounded-2xl border border-neutral-200 space-y-1.5 text-xs text-neutral-700">
                      <div className="flex justify-between gap-2">
                        <span>Mahsulotlar</span>
                        <span className="font-bold text-neutral-900 tabular-nums whitespace-nowrap">
                          {formatUzs(cartSubtotal)} so&apos;m
                        </span>
                      </div>
                      {productDiscountSavings > 0 && (
                        <div className="flex justify-between gap-2 text-emerald-700 font-bold tabular-nums">
                          <span>Mahsulot chegirmalari</span>
                          <span className="whitespace-nowrap">−{formatUzs(productDiscountSavings)} so&apos;m</span>
                        </div>
                      )}
                      {discountAmount > 0 && (
                        <div className="flex justify-between gap-2 text-emerald-700 font-bold tabular-nums">
                          <span>Promo-kod ({appliedPromoCode})</span>
                          <span className="whitespace-nowrap">−{formatUzs(discountAmount)} so&apos;m</span>
                        </div>
                      )}
                      {qtyDisc.applied.map((a) => (
                        <div key={a.ruleId} className="flex justify-between gap-2 text-emerald-700 font-bold tabular-nums">
                          <span className="truncate">
                            {a.discountType === 'bonus'
                              ? `Bonus (${a.title})`
                              : a.discountType === 'fixed'
                                ? `Chegirma (${a.title})`
                                : `Chegirma (${a.title} −${Math.round(a.percent * 100) / 100}%)`}
                          </span>
                          <span className="whitespace-nowrap">
                            {a.discountType === 'bonus'
                              ? `+${a.bonusQty} ${a.bonusProductName || a.unitLabel}`
                              : `−${formatUzs(a.amount)} so'm`}
                          </span>
                        </div>
                      ))}
                      <div className="flex justify-between gap-2 font-black text-base text-neutral-950 pt-2 border-t border-neutral-200 tabular-nums">
                        <span>Jami</span>
                        <span className="whitespace-nowrap">{formatUzs(finalCartTotal)} so&apos;m</span>
                      </div>
                      {totalCartSavings > 0 && (
                        <div className="pt-1 text-[11px] font-extrabold text-emerald-700 text-right tabular-nums">
                          Jami foydangiz: {formatUzs(totalCartSavings)} so&apos;m
                        </div>
                      )}
                    </div>

                    {systemSettings.checkoutNoticeEnabled !== false && systemSettings.checkoutNoticeText && !termsRemembered && (
                      <div className="bg-amber-50 border border-amber-300 p-3.5 rounded-2xl space-y-2 text-xs">
                        <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
                          <Info className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Eslatma va Shartlar:</span>
                        </div>
                        <div className="bg-white p-2.5 rounded-xl border border-amber-200 text-[11px] text-neutral-800 whitespace-pre-line leading-relaxed">
                          {systemSettings.checkoutNoticeText}
                        </div>
                        <label className="flex items-start gap-2 pt-1 cursor-pointer select-none min-h-[40px]">
                          <input
                            type="checkbox"
                            checked={isTermsAccepted}
                            onChange={(e) => {
                              setIsTermsAccepted(e.target.checked);
                              try {
                                if (e.target.checked) localStorage.setItem('tg_terms_ok', termsKey);
                                else localStorage.removeItem('tg_terms_ok');
                              } catch {}
                            }}
                            className="mt-0.5 w-4 h-4 accent-[#C8102E] rounded border-neutral-400 shrink-0 cursor-pointer"
                          />
                          <span className="text-xs font-extrabold text-neutral-900 leading-tight">
                            Shartlar bilan tanishdim va roziman (*)
                          </span>
                        </label>
                      </div>
                    )}

                    {cartNotice && (
                      <div className="bg-red-50 border border-red-300 text-red-800 px-3.5 py-2.5 rounded-2xl text-xs font-bold">
                        {cartNotice}
                      </div>
                    )}

                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      onClick={handlePlaceOrder}
                      disabled={isPlacingOrder || (minOrderAmount > 0 && finalCartTotal < minOrderAmount)}
                      className="w-full min-h-[48px] bg-[#C8102E] hover:bg-[#A50D26] disabled:bg-neutral-400 disabled:shadow-none disabled:cursor-not-allowed text-white font-black text-sm py-3.5 rounded-2xl shadow-lg shadow-[#C8102E]/20 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                      <span>
                        {isPlacingOrder
                          ? 'Yuborilmoqda...'
                          : minOrderAmount > 0 && finalCartTotal < minOrderAmount
                          ? `Minimal summa: ${minOrderAmount.toLocaleString('ru-RU')} so'm`
                          : `BUYURTMA BERISH · ${finalCartTotal.toLocaleString('ru-RU')} so'm`}
                      </span>
                    </motion.button>
                  </>
                )}
              </motion.div>
            )}

            {/* TAB 3: ORDER SUCCESS */}
            {activeTab === 'order_success' && activeOrder && (
              <motion.div
                key="tab-order-success"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
                className="p-4 sm:p-5 max-w-xl mx-auto space-y-4"
              >
                <div className="bg-[#1E1E1E] border border-neutral-800 p-6 rounded-3xl text-center space-y-3 shadow-lg text-white">
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 16 }}
                    className="w-16 h-16 bg-[#C8102E] text-white rounded-full flex items-center justify-center mx-auto font-bold shadow-lg shadow-[#C8102E]/30"
                  >
                    <svg viewBox="0 0 24 24" className="w-9 h-9" fill="none" stroke="currentColor" strokeWidth="3">
                      <motion.path
                        d="M5 13l4 4L19 7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.45, delay: 0.15, ease: EASE_OUT_EXPO }}
                      />
                    </svg>
                  </motion.div>
                  <h2 className="text-lg font-black text-white">BUYURTMANGIZ QABUL QILINDI!</h2>
                  <p className="text-xs text-neutral-300 font-mono font-bold tabular-nums">
                    Buyurtma №: {activeOrder.orderNumber}
                  </p>
                </div>

                <div className="bg-white p-4 rounded-3xl border border-neutral-200 space-y-3">
                  <h3 className="text-xs font-bold text-neutral-800">Yetkazib berish ma&apos;lumotlari:</h3>
                  <div className="bg-neutral-50 p-3 rounded-2xl border border-neutral-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-500">Kuryer:</span>
                      <strong className="text-neutral-900 font-bold">
                        {activeOrder.courierName || 'Tez orada biriktiriladi'}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-500">Jami summa:</span>
                      <span className="text-[#C8102E] font-bold font-mono tabular-nums">
                        {activeOrder.finalTotal.toLocaleString()} UZS
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    {activeOrder.courierPhone && normalizePhoneForTel(activeOrder.courierPhone) && (
                      <a
                        href={`tel:${normalizePhoneForTel(activeOrder.courierPhone)}`}
                        onClick={(e) =>
                          handleDialClick(e, activeOrder.courierPhone as string, { title: 'Kuryer', isSales: false })
                        }
                        className="flex-1 min-h-[44px] bg-neutral-100 hover:bg-neutral-200 border border-neutral-300 text-neutral-900 text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <PhoneCall className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                        <span>Kuryerga tel</span>
                      </a>
                    )}

                    <button
                      onClick={() => handleDownloadNakladnoy(activeOrder)}
                      className="flex-1 min-h-[44px] bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Nakladnoy Excel</span>
                    </button>
                  </div>
                </div>

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setActiveTab('catalog')}
                  className="w-full min-h-[48px] bg-[#C8102E] hover:bg-[#A50D26] text-white font-bold text-xs py-3 rounded-2xl shadow-md cursor-pointer"
                >
                  Katalogga qaytish
                </motion.button>
              </motion.div>
            )}

            {/* TAB 4: AI MASLAHATCHI */}
            {activeTab === 'ai' && (
              <motion.div
                key="tab-ai"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="p-3.5 sm:p-5 max-w-2xl mx-auto space-y-3 flex flex-col"
              >
                <div className="bg-[#1E1E1E] text-white p-3.5 rounded-2xl border border-neutral-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#C8102E] text-white flex items-center justify-center shrink-0">
                      <Bot className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-xs font-extrabold text-white truncate">AI Maslahatchi</h2>
                      <p className="text-[11px] text-neutral-400 truncate tabular-nums">
                        Real ombor bazasi · {availableProducts.length} ta sotuvdagi mahsulot
                      </p>
                    </div>
                  </div>
                  {aiMessages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAiMessages([])}
                      className="min-h-[36px] text-[11px] font-bold text-neutral-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-neutral-800 shrink-0 cursor-pointer"
                    >
                      Tozalash
                    </button>
                  )}
                </div>

                {aiMessages.length === 0 ? (
                  <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
                    <div className="space-y-1">
                      <h3 className="text-xs font-extrabold text-neutral-900">
                        Do&apos;koningiz uchun mahsulot tanlashda yordam beraman
                      </h3>
                      <p className="text-[11px] text-neutral-600 leading-relaxed">
                        Faqat hozir SalesDoctor omborida mavjud real mahsulotlar, narxlar va qoldiqlar asosida tavsiya beraman.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2">
                      {[
                        "Omborda bor eng xaridorgir mahsulotlarni tavsiya qiling",
                        "Narxi eng hamyonbop top tovarlarni ko'rsating",
                        "Qaysi brend va kategoriyalarda qoldiq ko'proq?",
                        "Savatdagi buyurtmamga qo'shimcha mos mahsulot tanlab bering",
                      ].map((q) => (
                        <motion.button
                          whileTap={{ scale: 0.98 }}
                          key={q}
                          type="button"
                          onClick={() => handleSendAiPrompt(q)}
                          disabled={isAiThinking}
                          className="min-h-[44px] text-left text-xs font-semibold text-neutral-800 bg-neutral-50 hover:bg-red-50 hover:text-red-700 border border-neutral-200 hover:border-red-200 px-3 py-2.5 rounded-xl transition-colors cursor-pointer"
                        >
                          {q}
                        </motion.button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {aiMessages.map((msg) => (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="space-y-2"
                      >
                        <div
                          className={`p-3 rounded-2xl text-xs leading-relaxed ${
                            msg.role === 'user'
                              ? 'bg-[#1E1E1E] text-white ml-8 font-medium'
                              : msg.isError
                              ? 'bg-red-50 border border-red-200 text-red-900 mr-4 font-semibold'
                              : 'bg-white border border-neutral-200 text-neutral-900 mr-4'
                          }`}
                        >
                          <p className="whitespace-pre-line">{msg.text}</p>
                        </div>

                        {msg.recommendedProducts && msg.recommendedProducts.length > 0 && (
                          <div className="space-y-1.5 mr-4">
                            <div className="text-[11px] font-bold text-neutral-500 px-1">
                              Tavsiya etilgan mahsulotlar
                            </div>
                            {msg.recommendedProducts.map((rp) => {
                              const stock = getTotalStock(rp, selectedBranch?.id);
                              const inCartQty = getItemQtyInCart(rp.id);
                              return (
                                <div
                                  key={rp.id}
                                  className="bg-white border border-neutral-200 rounded-xl p-2.5 flex items-center justify-between gap-2.5"
                                >
                                  <div
                                    className="min-w-0 flex-1 cursor-pointer"
                                    onClick={() => {
                                      setSelectedProductModal(rp);
                                      setModalSize(rp.sizes?.[0] || '');
                                      setModalColor(rp.colors?.[0] || '');
                                    }}
                                  >
                                    <div className="text-xs font-bold text-neutral-900 truncate">{rp.nameUz}</div>
                                    <div className="text-[11px] text-neutral-600 font-mono tabular-nums">
                                      {(rp.discountPrice || rp.price).toLocaleString()} UZS · Qoldiq: {stock} {rp.unit || 'dona'}
                                    </div>
                                  </div>
                                  {stock > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => addToCart(rp)}
                                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A50D26] text-white text-[11px] font-bold shrink-0 flex items-center gap-1 cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>{inCartQty > 0 ? `Savatda (${inCartQty})` : 'Savatga'}</span>
                                    </button>
                                  ) : (
                                    <span className="text-[11px] font-bold text-neutral-500 px-2">Tugagan</span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </motion.div>
                    ))}

                    {isAiThinking && (
                      <div className="bg-white border border-neutral-200 text-neutral-600 p-3 rounded-2xl text-xs font-medium mr-8 flex items-center gap-2">
                        <span>Real katalog tekshirilmoqda</span>
                        <span className="inline-flex gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C8102E] animate-bounce" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C8102E] animate-bounce [animation-delay:0.15s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C8102E] animate-bounce [animation-delay:0.3s]" />
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendAiPrompt();
                  }}
                  className="pt-2 flex gap-2"
                >
                  <input
                    type="text"
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    placeholder="Mahsulot yoki narx haqida so'rang..."
                    disabled={isAiThinking}
                    className="flex-1 bg-white text-xs text-neutral-900 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-neutral-300 focus:outline-none focus:border-[#C8102E]"
                  />
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="submit"
                    disabled={isAiThinking || !aiInput.trim()}
                    className="min-h-[44px] min-w-[44px] bg-[#C8102E] hover:bg-[#A50D26] disabled:opacity-50 text-white rounded-xl flex items-center justify-center px-3.5 transition-colors cursor-pointer"
                    aria-label="Yuborish"
                  >
                    <Send className="w-4 h-4" />
                  </motion.button>
                </form>
              </motion.div>
            )}

            {/* TAB 5: MY ORDERS */}
            {activeTab === 'orders' && (
              <motion.div
                key="tab-orders"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="p-3 sm:p-5 max-w-2xl mx-auto space-y-3"
              >
                <h2 className="font-extrabold text-base text-neutral-900 border-b border-neutral-200 pb-2">
                  Buyurtmalarim
                </h2>

                {myOrders.length === 0 ? (
                  <div className="bg-white border border-neutral-200 rounded-2xl text-center py-12 text-neutral-500 text-xs">
                    Hozircha buyurtmalar yo&apos;q
                  </div>
                ) : (
                  myOrders.map((o, idx) => (
                    <motion.div
                      key={o.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.2) }}
                      className="bg-white p-3.5 rounded-2xl border border-neutral-200 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-neutral-900">
                        <span className="font-mono tabular-nums truncate">Buyurtma #{o.orderNumber}</span>
                        <span className="text-[#C8102E] font-mono tabular-nums shrink-0 whitespace-nowrap">
                          {o.finalTotal.toLocaleString()} UZS
                        </span>
                      </div>

                      <div className="text-[11px] text-neutral-500 font-semibold">
                        {o.createdAt ? new Date(o.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}
                        {' · '}
                        {o.items?.length || 0} ta mahsulot
                      </div>

                      {o.orderStatus === 'cancelled' ? (
                        <div className="text-xs font-bold text-neutral-600 bg-neutral-100 rounded-xl px-3 py-2">Bekor qilingan</div>
                      ) : (
                        (() => {
                          const steps: Array<{ key: string; label: string }> = [
                            { key: 'pending', label: 'Qabul qilindi' },
                            { key: 'assembling', label: "Yig'ilmoqda" },
                            { key: 'in_delivery', label: "Yo'lda" },
                            { key: 'delivered', label: 'Yetkazildi' },
                          ];
                          const rank: Record<string, number> = { pending: 0, accepted: 0, assembling: 1, in_delivery: 2, delivered: 3 };
                          const current = rank[o.orderStatus] ?? 0;
                          return (
                            <div className="pl-1">
                              {steps.map((s, i) => {
                                const done = i < current || current === 3;
                                const isNow = i === current && current < 3;
                                return (
                                  <div key={s.key} className="flex gap-2.5">
                                    <div className="flex flex-col items-center">
                                      <span
                                        className={`w-3 h-3 rounded-full mt-0.5 shrink-0 ${
                                          isNow ? 'bg-[#C8102E] ring-4 ring-red-100' : done ? 'bg-emerald-500' : 'bg-neutral-200'
                                        }`}
                                      />
                                      {i < steps.length - 1 && (
                                        <span className={`w-0.5 flex-1 min-h-[14px] ${done ? 'bg-emerald-300' : 'bg-neutral-200'}`} />
                                      )}
                                    </div>
                                    <div className="pb-2 min-w-0">
                                      <div className={`text-xs font-bold ${isNow ? 'text-[#C8102E]' : done ? 'text-neutral-900' : 'text-neutral-400'}`}>
                                        {s.label}
                                      </div>
                                      {i === 0 && o.createdAt && (
                                        <div className="text-[10px] text-neutral-500 tabular-nums">
                                          {new Date(o.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                                        </div>
                                      )}
                                      {isNow && i === 2 && o.estimatedDeliveryTime && (
                                        <div className="text-[10px] text-neutral-500">Taxminan: {o.estimatedDeliveryTime}</div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()
                      )}

                      <div className="text-xs text-neutral-600">
                        <span>Manzil: {o.deliveryAddress?.address || '-'}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          onClick={() => handleReorder(o)}
                          className="min-h-[42px] bg-[#C8102E] hover:bg-[#A50D26] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Takrorlash</span>
                        </button>
                        {(() => {
                          const useCourier = Boolean(
                            o.courierPhone && o.orderStatus === 'in_delivery' && normalizePhoneForTel(o.courierPhone)
                          );
                          const targetPhone = useCourier ? (o.courierPhone as string) : contactPhone;
                          const targetTel = normalizePhoneForTel(targetPhone);
                          return (
                            <a
                              href={targetTel ? `tel:${targetTel}` : undefined}
                              onClick={(e) =>
                                handleDialClick(e, targetPhone, {
                                  title: useCourier ? 'Kuryer' : "Savdo bo'limi",
                                  isSales: !useCourier,
                                  telegram: useCourier ? undefined : 'https://t.me/ndGroupadmin',
                                })
                              }
                              className="min-h-[42px] bg-neutral-100 hover:bg-neutral-200 text-neutral-900 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <PhoneCall className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                              <span className="truncate">{useCourier ? 'Kuryer' : "Bog'lanish"}</span>
                            </a>
                          );
                        })()}
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => setSelectedTelegramNakladnoyOrder(o)}
                          className="flex-1 min-h-[42px] bg-[#1E1E1E] hover:bg-neutral-800 text-white text-xs font-bold py-2 rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-red-500" />
                          <span>Nakladnoy</span>
                        </button>
                        <button
                          onClick={() => handleDownloadNakladnoy(o)}
                          className="min-h-[42px] min-w-[44px] bg-neutral-100 hover:bg-neutral-200 text-neutral-800 border border-neutral-300 text-xs font-bold px-3 py-2 rounded-xl flex items-center justify-center cursor-pointer"
                          aria-label="Excel yuklab olish"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  ))
                )}
              </motion.div>
            )}

            {/* TAB 6: CLIENT PROFILE */}
            {activeTab === 'profile' && (
              <motion.div
                key="tab-profile"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="p-3.5 sm:p-5 max-w-2xl mx-auto space-y-3"
              >
                <div className="bg-white p-3.5 rounded-2xl border border-neutral-200 flex items-center justify-between gap-2.5 sm:gap-3">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white p-0.5 ring-2 ring-red-600 shrink-0 overflow-hidden">
                      <img
                        src="/brand/nd-logo.webp"
                        alt={brandName}
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-black text-neutral-900 leading-tight truncate">{customerName}</h2>
                      <p className="text-xs text-[#C8102E] font-mono font-bold leading-tight tabular-nums mt-0.5 truncate">
                        {customerPhone || 'Telefon kiritilmagan'}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveTab('orders')}
                    className="min-h-[40px] bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs px-3 sm:px-3.5 py-2 rounded-xl transition-colors shrink-0 cursor-pointer"
                  >
                    Buyurtmalarim
                  </button>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-neutral-200 space-y-3 text-xs">
                  <h3 className="font-bold text-neutral-800 text-xs">Do&apos;kon / Mijoz Ma&apos;lumotlari:</h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] text-neutral-500 font-medium block mb-1">Do&apos;kon / Ism:</label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          localStorage.setItem('tg_user_name', e.target.value);
                        }}
                        className="w-full bg-neutral-50 border border-neutral-200 rounded-xl p-2.5 font-bold text-neutral-900 text-xs focus:outline-none focus:border-[#C8102E]"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-neutral-500 font-medium block mb-1">Telefon raqam:</label>
                      <input
                        type="text"
                        value={customerPhone}
                        onChange={(e) => {
                          setCustomerPhone(e.target.value);
                          localStorage.setItem('tg_user_phone', e.target.value);
                        }}
                        placeholder="+998 90 ..."
                        className="w-full bg-neutral-50 border border-neutral-200 rounded-xl p-2.5 font-mono font-bold text-neutral-900 text-xs focus:outline-none focus:border-[#C8102E] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-neutral-500 font-medium block mb-1">
                      Doimiy yetkazib berish manzili:
                    </label>
                    <input
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => {
                        setDeliveryAddress(e.target.value);
                        localStorage.setItem('tg_user_address', e.target.value);
                      }}
                      placeholder="Do'kon manzili"
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl p-2.5 text-neutral-900 font-medium text-xs focus:outline-none focus:border-[#C8102E]"
                    />
                  </div>
                </div>

                {contactPhoneHref && (
                  <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-neutral-200 flex items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-red-50 text-[#C8102E] flex items-center justify-center shrink-0">
                        <PhoneCall className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-neutral-500 truncate">
                          Bog&apos;lanish uchun · Savdo bo&apos;limi
                        </div>
                        <div className="text-[13px] sm:text-sm font-black text-neutral-900 font-mono tabular-nums truncate">
                          {contactPhoneDisplay}
                        </div>
                      </div>
                    </div>
                    <a
                      href={contactPhoneHref}
                      onClick={(e) =>
                        handleDialClick(e, contactPhone, {
                          title: "Savdo bo'limi",
                          isSales: true,
                          telegram: 'https://t.me/ndGroupadmin',
                        })
                      }
                      className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#C8102E] hover:bg-[#A50D26] text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                      <span>Qo&apos;ng&apos;iroq</span>
                    </a>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Live floating promo prompt when buyer has an unfinished discount while browsing */}
      <AnimatePresence>
        {showCatalogPendingToast && topCatalogPending && (
          <CatalogPendingToast
            key={`toast-${topCatalogPending.ruleId}`}
            pending={topCatalogPending}
            hasFloatingCartDock={hasFloatingCartDock}
            extraDockHeight={hasMinOrderBar}
            onOpenRule={(ruleId) => openDiscountRuleInCatalog(ruleId, false)}
            onDismiss={() => setDismissedPendingKey(topPendingKey)}
          />
        )}
      </AnimatePresence>

      {/* 3. FLOATING CART DOCK (Always anchored above the fixed bottom footer) */}
      <AnimatePresence>
        {hasFloatingCartDock && (
          <motion.div
            key="floating-cart-bar"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 px-3 pointer-events-none"
          >
            <div className="max-w-xl mx-auto pointer-events-auto">
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={() => setActiveTab('cart')}
                className="w-full min-h-[48px] bg-[#C8102E] hover:bg-[#A50D26] text-white font-black py-3 px-3 sm:px-4 rounded-2xl shadow-xl shadow-[#C8102E]/25 flex items-center justify-between transition-colors border border-red-400/30 cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold truncate min-w-0">
                      🛒 {cartTotalItemsCount} ta ·{' '}
                      <span className="hidden min-[360px]:inline">Savatga o&apos;tish</span>
                      <span className="min-[360px]:hidden">Savat</span>
                    </span>
                    <span className="flex items-center gap-1 text-[13px] min-[375px]:text-sm font-black tabular-nums whitespace-nowrap shrink-0">
                      {finalCartTotal.toLocaleString('ru-RU')} so&apos;m
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </span>
                  </div>
                  {minOrderAmount > 0 && finalCartTotal < minOrderAmount && (
                    <div className="mt-1.5 text-left">
                      <div className="h-1.5 rounded-full bg-white/30 overflow-hidden">
                        <div
                          className="h-full bg-white rounded-full"
                          style={{ width: `${Math.min(100, Math.round((finalCartTotal / minOrderAmount) * 100))}%` }}
                        />
                      </div>
                      <div className="text-[10px] font-semibold mt-1 opacity-90">
                        Minimal buyurtmagacha yana {(minOrderAmount - finalCartTotal).toLocaleString('ru-RU')} so&apos;m
                      </div>
                    </div>
                  )}
                </div>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. FIXED PINNED BOTTOM NAVIGATION BAR (Never falls down regardless of catalog length) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#1E1E1E]/95 backdrop-blur-md border-t border-white/10 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-xl mx-auto grid grid-cols-5 h-16 px-0.5 sm:px-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.isActiveCheck ? item.isActiveCheck(activeTab) : activeTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`relative min-w-0 min-h-[44px] px-0.5 flex flex-col items-center justify-center text-[10px] max-[359px]:text-[9px] font-bold transition-colors cursor-pointer ${
                  isActive ? 'text-red-500 font-extrabold' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="activeBottomTabLine"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute top-0 inset-x-2 sm:inset-x-3 h-[2.5px] bg-red-500 rounded-b-full"
                  />
                )}

                <motion.div
                  animate={{ y: isActive ? -1.5 : 0 }}
                  transition={{ duration: 0.16 }}
                  className="relative"
                >
                  <Icon className="w-5 h-5 mb-0.5" />
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <motion.span
                      key={item.badge}
                      initial={{ scale: 0.6 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 20 }}
                      className="absolute -top-1.5 -right-2.5 bg-[#C8102E] text-white font-black text-[9px] min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center shadow tabular-nums"
                    >
                      {item.badge}
                    </motion.span>
                  )}
                </motion.div>
                <span className="leading-none mt-0.5 truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Product Detail Modal */}
      <AnimatePresence>
        {selectedProductModal && (
          <motion.div
            key="product-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setSelectedProductModal(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              key="product-modal-sheet"
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-neutral-200 rounded-t-3xl sm:rounded-3xl p-5 max-w-md w-full max-h-[90dvh] overflow-y-auto space-y-4 shadow-2xl relative"
            >
              <button
                onClick={() => setSelectedProductModal(null)}
                className="absolute top-4 right-4 min-h-[40px] min-w-[40px] flex items-center justify-center text-neutral-400 hover:text-neutral-900 rounded-full hover:bg-neutral-100 cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex gap-3.5 items-center pr-8">
                <div className="w-20 h-20 bg-neutral-50 border border-neutral-200 rounded-2xl p-1.5 shrink-0 flex items-center justify-center">
                  {!failedImages[selectedProductModal.id] && getAutoProductImage(selectedProductModal) ? (
                    <img
                      src={getAutoProductImage(selectedProductModal)}
                      alt={selectedProductModal.nameUz}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [selectedProductModal.id]: true }))
                      }
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Package className="w-8 h-8 text-neutral-300" />
                  )}
                </div>
                <div className="min-w-0">
                  {selectedProductModal.brand && (
                    <span className="text-[11px] text-[#C8102E] font-extrabold uppercase tracking-wide block">
                      {selectedProductModal.brand}
                    </span>
                  )}
                  <h3 className="font-bold text-neutral-900 text-sm leading-snug mt-0.5">
                    {selectedProductModal.nameUz}
                  </h3>
                  <div className="flex items-baseline gap-2 mt-1">
                    {!(Number(selectedProductModal.price) > 0) ? (
                      <div className="text-sm font-extrabold text-amber-700">Narx yangilanmoqda</div>
                    ) : (
                      <>
                        <div className="text-base font-extrabold text-neutral-950 font-mono tabular-nums">
                          {formatUzs(effectiveUnitPrice(selectedProductModal))} so&apos;m
                        </div>
                        {effectiveUnitPrice(selectedProductModal) < Number(selectedProductModal.price) && (
                          <span className="text-xs text-neutral-400 line-through font-semibold tabular-nums">
                            {formatUzs(selectedProductModal.price)} so&apos;m
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {(() => {
                const modalRules = activeQtyRules.filter((r) =>
                  qtyRuleMatches(r, {
                    productId: selectedProductModal.id,
                    categoryId: selectedProductModal.categoryId,
                    brand: selectedProductModal.brand,
                  })
                );
                return modalRules.length > 0 ? (
                  <CategoryDiscountBanner
                    rules={modalRules}
                    qtyDisc={qtyDisc}
                    allProducts={availableProducts}
                    scopeNoun={modalRules.length === 1 ? getRuleScopeNoun(modalRules[0]) : undefined}
                  />
                ) : null;
              })()}

              {selectedProductModal.sizes && selectedProductModal.sizes.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-neutral-700">O&apos;lcham / Hajm:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProductModal.sizes.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setModalSize(sz)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          modalSize === sz
                            ? 'bg-[#C8102E] text-white border-[#C8102E]'
                            : 'bg-neutral-50 text-neutral-800 border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedProductModal.colors && selectedProductModal.colors.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-neutral-700">Tur / Rang:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProductModal.colors.map((cl) => (
                      <button
                        key={cl}
                        type="button"
                        onClick={() => setModalColor(cl)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          modalColor === cl
                            ? 'bg-[#1E1E1E] text-white border-[#1E1E1E]'
                            : 'bg-neutral-50 text-neutral-800 border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        {cl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedProductModal.description && (
                <p className="text-xs text-neutral-600 bg-neutral-50 p-3 rounded-xl border border-neutral-200 leading-relaxed">
                  {selectedProductModal.description}
                </p>
              )}

              {!isProductInStock(selectedProductModal, selectedBranch?.id) ? (
                <div className="bg-red-50 border border-red-200 text-red-700 p-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#C8102E] shrink-0" />
                  <span>Hozirda ushbu mahsulot omborda tugagan.</span>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 tabular-nums">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Omborda bor: {getTotalStock(selectedProductModal, selectedBranch?.id)}{' '}
                    {selectedProductModal.unit || 'dona'}
                  </span>
                </div>
              )}

              <motion.button
                whileTap={{ scale: 0.98 }}
                disabled={!isProductInStock(selectedProductModal, selectedBranch?.id) || !(Number(selectedProductModal.price) > 0)}
                onClick={() => {
                  addToCart(selectedProductModal, modalSize, modalColor);
                  setSelectedProductModal(null);
                }}
                className={`w-full min-h-[48px] py-3 rounded-2xl font-extrabold text-xs shadow-md flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  !isProductInStock(selectedProductModal, selectedBranch?.id) || !(Number(selectedProductModal.price) > 0)
                    ? 'bg-neutral-200 text-neutral-400 cursor-not-allowed border border-neutral-300'
                    : 'bg-[#C8102E] hover:bg-[#A50D26] text-white shadow-[#C8102E]/20'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>{!(Number(selectedProductModal.price) > 0) ? 'Narx yangilanmoqda' : "Savatga Qo'shish"}</span>
              </motion.button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Nakladnoy Modal */}
      {selectedTelegramNakladnoyOrder && (
        <NakladnoyModal
          order={selectedTelegramNakladnoyOrder}
          onClose={() => setSelectedTelegramNakladnoyOrder(null)}
        />
      )}

      {/* Bot & Mini App Tutorial Video Modal */}
      <GuideVideoModal
        open={isGuideModalOpen}
        hasCustomVideo={hasGuideVideo}
        onClose={() => setIsGuideModalOpen(false)}
      />

      {/* All Active Discounts Sheet */}
      <AllDiscountsSheet
        open={isAllDiscountsOpen}
        onClose={() => setIsAllDiscountsOpen(false)}
        rules={activeQtyRules}
        promotions={activePromotions}
        categories={categories}
        allProducts={availableProducts}
        qtyDisc={qtyDisc}
        onSelectRule={(ruleId) => openDiscountRuleInCatalog(ruleId, false)}
        onApplyPromoCode={handleSelectPromoFromBanner}
      />

      {/* Camera QR & Barcode Scanner Modal */}
      <QrScannerModal
        open={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onDetected={handleQrCodeDetected}
        title="Mahsulot QR Skaneri"
        subtitle="Mahsulot QR kodini skanerlang — katalogdan darhol topamiz"
      />
    </div>
  );
};


/**
 * Gorizontal qator: faqat qo'lda (barmoq bilan) suriladi — avtomatik aylanish olib tashlandi (telefonda qotayotgan edi).
 */
function AutoScrollRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 overflow-x-auto overscroll-x-contain no-scrollbar py-1 px-0.5 [-webkit-overflow-scrolling:touch]">
      {children}
    </div>
  );
}
