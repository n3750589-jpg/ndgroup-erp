export type UserRole = 'super_admin' | 'branch_admin' | 'cashier' | 'courier' | 'customer';

export type PaymentMethod = 'click' | 'payme' | 'uzum' | 'paynet' | 'visa_mastercard' | 'cash' | 'terminal' | 'split';

export type OrderStatus = 'pending' | 'accepted' | 'assembling' | 'in_delivery' | 'delivered' | 'cancelled';

export type DeliveryType = 'express' | 'standard' | 'pickup';

export interface Branch {
  id: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
  isMain: boolean;
  activeCouriers: number;
  dailyRevenue: number;
  salesDocId?: string;
  salesDocCode1C?: string;
}

export interface Category {
  id: string;
  nameUz: string;
  nameRu: string;
  nameEn: string;
  icon: string;
  slug: string;
  isHidden?: boolean;
  /** Admin belgilagan TOP kategoriya — mijoz panelida birinchi qatorda, TOP belgisi bilan */
  isTop?: boolean;
  /** Admin yuklagan kategoriya rasmi (data:image yoki https) — mijoz panelidagi yumaloq belgida */
  imageUrl?: string;
  salesDocId?: string;
  salesDocCode1C?: string;
}

export interface PriceType {
  id: string;
  nameUz: string;
  code: string;
  defaultMarkupPercent: number;
  isDefaultClientPrice?: boolean;
  description?: string;
  salesDocId?: string;
  salesDocCode1C?: string;
}

export interface AgentPermissions {
  allowedCategoryIds?: string[];
  allowedProductIds?: string[];
  assignedPriceTypeId?: string;
  maxDiscountPercent?: number;
  canCollectPayments?: boolean;
  canCreateClients?: boolean;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  nameUz: string;
  nameRu: string;
  nameEn: string;
  categoryId: string;
  brand: string;
  price: number;
  discountPrice?: number;
  costPrice: number;
  prices?: Record<string, number>;
  unit: 'kg' | 'dona' | 'litr' | 'quti' | 'pachka' | string;
  image: string;
  description: string;
  expiryDays: number;
  isPopular?: boolean;
  isPromotional?: boolean;
  isHidden?: boolean;
  stockByBranch: Record<string, number>;
  minStockAlert: number;
  tags: string[];
  sizes?: string[];
  colors?: string[];
  salesDocId?: string;
  salesDocCode1C?: string;
  salesDocImageId?: string;
  weight?: number;
  packQuantity?: number;
  createdAt?: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  image: string;
  selectedSize?: string;
  selectedColor?: string;
  salesDocProductId?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId?: string;
  clientId?: string;
  agentName?: string;
  customerName: string;
  customerPhone: string;
  customerTelegramId?: string;
  branchId: string;
  branchName: string;
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  cashbackUsed: number;
  cashbackEarned: number;
  deliveryFee: number;
  finalTotal: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'unpaid' | 'refunded';
  orderStatus: OrderStatus;
  deliveryType: DeliveryType;
  deliveryAddress: {
    address: string;
    lat?: number;
    lng?: number;
    notes?: string;
  };
  courierId?: string;
  courierName?: string;
  courierPhone?: string;
  estimatedDeliveryTime?: string;
  proofImage?: string;
  salesDocOrderId?: string;
  salesDocSyncError?: string;
  promoCode?: string;
  /** Qo'llangan miqdor chegirmalari (server hisoblaydi) */
  appliedQtyDiscounts?: {
    ruleId?: string;
    title: string;
    percent: number;
    discountType?: 'percent' | 'fixed' | 'bonus';
    bonusQty?: number;
    bonusProductName?: string;
    amount: number;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  telegramId?: string;
  name: string;
  phone: string;
  role: UserRole;
  branchId?: string;
  avatar?: string;
  loyaltyPoints: number;
  cashbackBalance: number;
  totalOrders: number;
  totalSpent: number;
  vipTier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  referralCode: string;
  joinedDate: string;
}

export interface Courier {
  id: string;
  name: string;
  phone: string;
  branchId: string;
  status: 'available' | 'delivering' | 'offline';
  vehicleType: 'car' | 'scooter' | 'bicycle';
  rating: number;
  totalDelivered: number;
  currentLat: number;
  currentLng: number;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  action: string;
  module: 'POS' | 'Inventory' | 'Orders' | 'Security' | 'AI' | 'Branches' | 'SalesDoctor' | 'CRM';
  details: string;
  ipAddress: string;
}

export interface InventoryMovement {
  id: string;
  productId: string;
  productName: string;
  branchId: string;
  type: 'IN' | 'OUT' | 'ADJUSTMENT' | 'TRANSFER' | 'EXPIRED';
  quantity: number;
  batchNumber: string;
  expiryDate: string;
  reason: string;
  performedBy: string;
  createdAt: string;
}

export interface SalesForecastItem {
  productId: string;
  productName: string;
  currentStock: number;
  predictedDemandNext7Days: number;
  recommendedRestock: number;
  riskOfStockout: 'High' | 'Medium' | 'Low';
  suggestedActionUz: string;
}

export interface MarketingCampaign {
  id: string;
  title: string;
  channel: 'telegram' | 'sms' | 'email';
  targetAudience: string;
  content: string;
  status: 'draft' | 'scheduled' | 'sent';
  sentCount: number;
  conversionRate: number;
}

export interface POSReceipt {
  id: string;
  receiptNumber: string;
  items: Array<{ productName: string; quantity: number; unitPrice: number; totalPrice: number }>;
  totalAmount: number;
  paymentMethod: string;
  createdAt: string;
}

export interface Territory {
  id: string;
  name: string;
  code?: string;
  description?: string;
  active?: boolean;
  salesDocId?: string;
}

export interface Client {
  id: string;
  companyName: string;
  inn: string;
  contactName: string;
  phone: string;
  address: string;
  lat?: number;
  lng?: number;
  locationUrl?: string;
  assignedAgentName: string;
  creditLimit: number;
  currentDebt: number;
  status: 'active' | 'blocked' | 'pending';
  territoryId?: string;
  territoryName?: string;
  salesDocId?: string;
  salesDocCode1C?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  role: 'super_admin' | 'manager' | 'sales_agent' | 'courier' | 'accountant';
  phone: string;
  email: string;
  login?: string;
  password?: string;
  branchName: string;
  status: 'active' | 'on_leave' | 'inactive';
  joinedDate: string;
  permissions?: AgentPermissions;
}

export interface PaymentRecord {
  id: string;
  paymentNumber: string;
  clientId: string;
  clientName: string;
  amount: number;
  paymentMethod: 'cash' | 'bank_transfer' | 'click' | 'payme';
  referenceNo: string;
  notes: string;
  date: string;
  createdByName: string;
}

export interface AktSverkaEntry {
  id: string;
  date: string;
  documentNo: string;
  type: 'shipment' | 'payment';
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface Promotion {
  id: string;
  title: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  startDate: string;
  endDate: string;
  active: boolean;
}

export interface SystemSettings {
  minOrderAmountClient: number;
  minOrderAmountAgent: number;
  isGeolocationRequiredForClient: boolean;
  allowCustomAgentDiscounts?: boolean;
  checkoutNoticeText?: string;
  checkoutNoticeEnabled?: boolean;
  companyName?: string;
  companyInfoText?: string;
  contactPhone?: string;
  territories?: Territory[];
}

export interface PartnerBrand {
  id: string;
  name: string;
  logoUrl: string;
  active: boolean;
  createdAt?: string;
  /** Shu brendga ulangan mahsulot kategoriyalari (admin belgilaydi). Bo'sh bo'lsa — mahsulotdagi brend nomi bo'yicha. */
  categoryIds?: string[];
}

export type AiProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'deepseek'
  | 'xai'
  | 'mistral';

/** Admin panelga qaytadigan AI holati. Kalitning o'zi hech qachon qaytarilmaydi. */
export interface AiConfigStatus {
  configured: boolean;
  provider: AiProviderId | null;
  providerLabel: string | null;
  model: string | null;
  keyHint: string | null;
  source: 'admin' | 'env' | 'none';
  verifiedAt?: string | null;
  lastError?: string | null;
}

export interface TelegramAdminEntry {
  chatId: string;
  name: string;
  active: boolean;
}

export interface SalesDocBonusItem {
  sdId: string;
  csId?: string;
  name: string;
  active: boolean;
  linkedRuleId?: string;
  rawType?: string;
}

export interface SalesDocDiscountProbeEntry {
  method: string;
  endpoint: 'v2' | 'v4';
  status: 'ok' | 'empty' | 'error';
  count: number;
  sampleKeys?: string[];
  error?: string;
}

export interface SalesDocConfigStatus {
  configured: boolean;
  connected: boolean;
  baseUrl: string;
  login: string;
  hasPassword: boolean;
  filialId: string;
  filialName: string;
  priceTypeId: string;
  priceTypeName: string;
  warehouseId: string;
  warehouseName: string;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  cachedPhotosCount?: number;
  totalPhotoProductsCount?: number;
  lastPhotoSyncError?: string | null;
  lastDiscountSyncAt?: string | null;
  lastDiscountSyncNote?: string | null;
  discountProbeSummary?: SalesDocDiscountProbeEntry[];
  autoSyncIntervalMinutes?: number;
  syncedCounts: {
    categories: number;
    products: number;
    units: number;
    brands: number;
    warehouses: number;
    clients: number;
    territories: number;
    priceTypes: number;
    discounts?: number;
  };
  bonuses?: SalesDocBonusItem[];
  filials: Array<{ name: string; domain: string; prefix: string; filial_id: string }>;
  availablePriceTypes: Array<{ SD_id: string; CS_id?: string; name: string; type?: string; active?: string }>;
  availableWarehouses: Array<{ SD_id: string; CS_id?: string; name: string; active?: string }>;
}

export type QtyDiscountType = 'percent' | 'fixed' | 'bonus' | 'info';

/** SalesDoctor'dan sinxronlangan yoki admin qo'lda kiritgan chegirma/aksiya qoidasi. */
export interface QtyDiscountRule {
  id: string;
  title: string;
  /** all → barcha mahsulotlar; category → kategoriya ID; brand → brend nomi; product → mahsulot ID */
  scope: 'all' | 'category' | 'brand' | 'product';
  targetIds: string[];
  /** Hisob turi: qty — miqdor (kg, korobka, dona); amount — summa (so'm). Bo'lmasa — qty */
  basis?: 'qty' | 'amount';
  /** Chegara: basis=qty bo'lsa miqdor, basis=amount bo'lsa so'm (info aksiyada 0 bo'lishi mumkin) */
  minQty: number;
  /** Ko'rsatish uchun birlik: kg, korobka, dona */
  unitLabel: string;
  percent: number;
  /** percent (standart), fixed (so'm), bonus (bepul mahsulot), info (SalesDoctor'dan faqat nomi kelgan aksiya) */
  discountType?: QtyDiscountType;
  /** fixed bo'lsa so'm summasi, bonus bo'lsa bepul miqdor */
  discountValue?: number;
  bonusProductId?: string;
  bonusProductName?: string;
  /** Kartochka o'ng burchagidagi qisqa teg (masalan: SEMICHKA, BRANDO) */
  badgeLabel?: string;
  /** Qo'shimcha shart matni */
  description?: string;
  /** Qoida manbasi: manual (admin) yoki salesdoc (SalesDoctor sinxron) */
  source?: 'manual' | 'salesdoc';
  /** SalesDoctor bonus/aksiya ID si */
  salesDocId?: string;
  /** SalesDoctor aniq mahsulot/shart bermaganligi sababli hali admin tasdig'ini kutmoqda (botda ko'rinmaydi) */
  unverifiedTargets?: boolean;
  /** SalesDoctor'da o'chirilgani sababli avtomatik to'xtatilgan vaqt */
  deactivatedBySalesDocAt?: string;
  active: boolean;
  startDate?: string;
  endDate?: string;
}

export interface QtyDiscountLine {
  productId: string;
  categoryId?: string;
  brand?: string;
  quantity: number;
  lineTotal: number;
}

export interface QtyDiscountApplied {
  ruleId: string;
  title: string;
  badgeLabel?: string;
  percent: number;
  discountType: 'percent' | 'fixed' | 'bonus';
  discountValue?: number;
  bonusQty?: number;
  bonusProductId?: string;
  bonusProductName?: string;
  basis: 'qty' | 'amount';
  qty: number;
  minQty: number;
  unitLabel: string;
  amount: number;
  matchingProductIds: string[];
}

export interface QtyDiscountPending {
  ruleId: string;
  title: string;
  badgeLabel?: string;
  percent: number;
  discountType: 'percent' | 'fixed' | 'bonus';
  discountValue?: number;
  bonusQty?: number;
  bonusProductName?: string;
  qty: number;
  minQty: number;
  missing: number;
  unitLabel: string;
  basis: 'qty' | 'amount';
  currentTotal: number;
  referenceUnitPrice: number;
  /** Aksiya shartiga yetkazsa qancha so'm foyda qilishi */
  estimatedSavings: number;
  progressPercent: number;
  matchingProductIds: string[];
}

export interface QtyDiscountResult {
  total: number;
  applied: QtyDiscountApplied[];
  pending: QtyDiscountPending[];
  /** Har bir mahsulot ID bo'yicha qo'llangan eng katta foiz (SalesDoctor setOrder.discount uchun) */
  linePercentByProductId: Record<string, number>;
}

export function formatUzs(value: number): string {
  const n = Math.round(Number(value) || 0);
  return n.toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
}

export function getQtyRuleType(rule: QtyDiscountRule): QtyDiscountType {
  if (rule.discountType === 'fixed' || rule.discountType === 'bonus' || rule.discountType === 'info') {
    return rule.discountType;
  }
  return 'percent';
}

export function qtyRuleMatches(rule: QtyDiscountRule, line: { productId: string; categoryId?: string; brand?: string }): boolean {
  if (rule.scope === 'all') return true;
  const ids = rule.targetIds || [];
  if (rule.scope === 'category') return Boolean(line.categoryId && ids.includes(line.categoryId));
  if (rule.scope === 'product') return ids.includes(line.productId);
  const b = String(line.brand || '').trim().toLowerCase();
  return Boolean(b) && ids.some((t) => String(t).trim().toLowerCase() === b);
}

/** Chegarani o'qiladigan ko'rinishda: «4 korobka», «400 000 so'm» */
export function formatQtyThreshold(rule: Pick<QtyDiscountRule, 'basis' | 'minQty' | 'unitLabel'>, value?: number): string {
  const v = value === undefined ? rule.minQty : value;
  if (rule.basis === 'amount') return `${formatUzs(v)} so'm`;
  const rounded = Math.round((Number(v) || 0) * 100) / 100;
  return `${rounded} ${rule.unitLabel || 'dona'}`;
}

/** Kartochkadagi asosiy katta yozuv: «-3%», «-50 000», «10+1», «AKSIYA» */
export function formatQtyRuleHeadline(rule: QtyDiscountRule): string {
  const t = getQtyRuleType(rule);
  if (t === 'fixed') return `−${formatUzs(rule.discountValue || 0)}`;
  if (t === 'bonus') {
    const bonus = Math.round((rule.discountValue || 1) * 100) / 100;
    if (rule.basis !== 'amount' && rule.minQty > 0 && rule.minQty <= 999) {
      return `${Math.round(rule.minQty)}+${bonus}`;
    }
    return `+${bonus} bonus`;
  }
  if (t === 'info') return 'AKSIYA';
  return `−${Math.round((rule.percent || 0) * 100) / 100}%`;
}

/** Qisqa shart matni: «20 kg va undan ko'p olsangiz» */
export function formatQtyCondition(rule: QtyDiscountRule, scopeNoun?: string): string {
  if (rule.description && rule.description.trim()) return rule.description.trim();
  const t = getQtyRuleType(rule);
  if (t === 'info') return rule.title;
  const threshold = formatQtyThreshold(rule);
  const noun = scopeNoun ? ` ${scopeNoun}` : '';
  if (t === 'bonus') {
    const bonus = Math.round((rule.discountValue || 1) * 100) / 100;
    const gift = rule.bonusProductName ? rule.bonusProductName : rule.unitLabel || 'dona';
    return `${threshold}${noun} olsangiz +${bonus} ${gift} sovg'a`;
  }
  if (t === 'fixed') {
    return `${threshold}${noun} va undan ko'p olsangiz −${formatUzs(rule.discountValue || 0)} so'm`;
  }
  return `${threshold}${noun} va undan ko'p olsangiz`;
}

/** O'zbekiston vaqti (Asia/Tashkent, doimiy UTC+05:00, yozgi vaqt yo'q) */
export const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function getTashkentNowIso(date: Date = new Date()): string {
  return new Date(date.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 19);
}

export function getTashkentToday(date: Date = new Date()): string {
  return new Date(date.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

/** Sana yoki sana+vaqtni Tashkent (UTC+5) formatiga keltiradi: YYYY-MM-DD yoki YYYY-MM-DDTHH:mm */
export function normalizeScheduleDateTime(raw: unknown): string | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1_000_000_000_000 ? raw : raw > 1_000_000_000 && raw < 4_102_444_800 ? raw * 1000 : NaN;
    if (Number.isFinite(ms)) return new Date(ms + TASHKENT_OFFSET_MS).toISOString().slice(0, 16);
    return undefined;
  }

  const s = String(raw).trim();
  if (!s) return undefined;

  if (/^\d{10,13}$/.test(s)) {
    return normalizeScheduleDateTime(Number(s));
  }

  // ISO with explicit timezone offset (Z or ±HH:MM) -> convert to Asia/Tashkent
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const ms = Date.parse(s.replace(' ', 'T'));
    if (Number.isFinite(ms)) return new Date(ms + TASHKENT_OFFSET_MS).toISOString().slice(0, 16);
    return undefined;
  }

  // YYYY-MM-DD[T| ]HH:mm(:ss)
  const isoDt = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (isoDt) {
    const [, y, m, d, hh, mm] = isoDt;
    if (!isValidCalendarDate(Number(y), Number(m), Number(d))) return undefined;
    if (hh === undefined || mm === undefined) return `${y}-${m}-${d}`;
    const h = Number(hh);
    const min = Number(mm);
    if (h > 23 || min > 59) return undefined;
    return `${y}-${m}-${d}T${hh}:${mm}`;
  }

  // DD.MM.YYYY[ HH:mm(:ss)] or DD/MM/YYYY
  const dmy = s.match(/^(\d{2})[./](\d{2})[./](\d{4})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const [, d, m, y, hh, mm] = dmy;
    if (!isValidCalendarDate(Number(y), Number(m), Number(d))) return undefined;
    if (hh === undefined || mm === undefined) return `${y}-${m}-${d}`;
    const h = Number(hh);
    const min = Number(mm);
    if (h > 23 || min > 59) return undefined;
    return `${y}-${m}-${d}T${hh}:${mm}`;
  }

  return undefined;
}

export function parseScheduleBoundMs(value: string | undefined, bound: 'start' | 'end'): number | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ms = Date.parse(bound === 'start' ? `${s}T00:00:00+05:00` : `${s}T23:59:59.999+05:00`);
    return Number.isFinite(ms) ? ms : null;
  }
  const dt = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?$/);
  if (dt) {
    const [, datePart, hmPart, secPart] = dt;
    const sec = secPart !== undefined ? secPart : bound === 'start' ? '00' : '59.999';
    const ms = Date.parse(`${datePart}T${hmPart}:${sec}+05:00`);
    return Number.isFinite(ms) ? ms : null;
  }
  const fallback = Date.parse(s);
  return Number.isFinite(fallback) ? fallback : null;
}

function parseNowRefMs(nowRef?: string | number | Date): number {
  if (nowRef === undefined) return Date.now();
  if (typeof nowRef === 'number') return Number.isFinite(nowRef) ? nowRef : Date.now();
  if (nowRef instanceof Date) return Number.isFinite(nowRef.getTime()) ? nowRef.getTime() : Date.now();
  const s = String(nowRef).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ms = Date.parse(`${s}T12:00:00+05:00`);
    return Number.isFinite(ms) ? ms : Date.now();
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/.test(s)) {
    const ms = Date.parse(`${s.replace(' ', 'T')}+05:00`);
    return Number.isFinite(ms) ? ms : Date.now();
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : Date.now();
}

export type ScheduleStatus = 'active' | 'scheduled' | 'expired' | 'inactive';

export function getScheduleStatus(
  startDate?: string,
  endDate?: string,
  active = true,
  nowRef?: string | number | Date
): ScheduleStatus {
  const nowMs = parseNowRefMs(nowRef);
  const endMs = parseScheduleBoundMs(endDate, 'end');
  if (endMs !== null && nowMs > endMs) return 'expired';
  if (!active) return 'inactive';
  const startMs = parseScheduleBoundMs(startDate, 'start');
  if (startMs !== null && nowMs < startMs) return 'scheduled';
  return 'active';
}

export function isDateRangeActive(startDate?: string, endDate?: string, nowRef?: string | number | Date): boolean {
  return getScheduleStatus(startDate, endDate, true, nowRef) === 'active';
}

export function formatScheduleLabel(value?: string): string {
  if (!value) return '';
  const norm = normalizeScheduleDateTime(value) || value;
  const m = norm.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?$/);
  if (!m) return value;
  return m[4] ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}` : `${m[3]}.${m[2]}.${m[1]}`;
}

export function formatShortExpiry(endDate?: string): string {
  if (!endDate) return '';
  const norm = normalizeScheduleDateTime(endDate) || endDate;
  const m = norm.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?$/);
  if (!m) return '';
  return m[4] ? `${m[3]}.${m[2]} ${m[4]} gacha` : `${m[3]}.${m[2]} gacha`;
}

export function isQtyRuleActive(rule: QtyDiscountRule, nowRef?: string | number | Date): boolean {
  if (getScheduleStatus(rule.startDate, rule.endDate, rule.active, nowRef) !== 'active') return false;
  const t = getQtyRuleType(rule);
  if (t === 'info') return Boolean(rule.title && rule.title.trim());
  if (!(rule.minQty > 0)) return false;
  if (t === 'fixed' || t === 'bonus') return (Number(rule.discountValue) || 0) > 0;
  return (Number(rule.percent) || 0) > 0;
}

/** Mijoz botida faqat aniq mahsulot/shartga ega va muddati o'tmagan qoidalar ko'rsatiladi va hisoblanadi. */
export function isQtyRuleBuyerVisible(rule: QtyDiscountRule, nowRef?: string | number | Date): boolean {
  if (!isQtyRuleActive(rule, nowRef)) return false;
  if (getQtyRuleType(rule) === 'info') return false;
  if (rule.unverifiedTargets) return false;
  if (rule.scope !== 'all' && (!Array.isArray(rule.targetIds) || rule.targetIds.length === 0)) return false;
  return true;
}

/** Savatda hali 0 bo'lganda shartni bajarsa taxminiy foydani hisoblaydi (so'mda). */
export function estimateRuleSavingsForThreshold(
  rule: QtyDiscountRule,
  matchingProducts: Array<{ id?: string; price: number; discountPrice?: number }>,
  allProducts?: Array<{ id?: string; price: number; discountPrice?: number }>
): number {
  const t = getQtyRuleType(rule);
  if (t === 'info') return 0;
  if (t === 'fixed') return Math.max(0, Math.round(Number(rule.discountValue) || 0));

  const effectivePrices = matchingProducts
    .map((p) => Number(p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price) || 0)
    .filter((v) => v > 0);
  const minPrice = effectivePrices.length > 0 ? Math.min(...effectivePrices) : 0;

  if (t === 'bonus') {
    const bonusCount = Number(rule.discountValue) || 1;
    const pool = allProducts && allProducts.length > 0 ? allProducts : matchingProducts;
    const bonusProd = rule.bonusProductId ? pool.find((p) => p.id === rule.bonusProductId) : undefined;
    const bonusPrice = bonusProd
      ? Number(bonusProd.discountPrice && bonusProd.discountPrice < bonusProd.price ? bonusProd.discountPrice : bonusProd.price) || minPrice
      : minPrice;
    return Math.max(0, Math.round(bonusCount * bonusPrice));
  }

  if (rule.basis === 'amount') {
    return Math.max(0, Math.round((rule.minQty * rule.percent) / 100));
  }
  return Math.max(0, Math.round((rule.minQty * minPrice * rule.percent) / 100));
}

/** Savat bo'yicha chegirmani hisoblaydi. Har bir qatorga eng katta mos foiz qo'llanadi (foizlar qo'shilib ketmaydi). */
export function calcQtyDiscounts(
  rules: QtyDiscountRule[],
  lines: QtyDiscountLine[],
  nowRef?: string | number | Date
): QtyDiscountResult {
  const active = (rules || []).filter((r) => isQtyRuleBuyerVisible(r, nowRef));
  const statsByRule = new Map<
    string,
    { qty: number; currentTotal: number; currentUnits: number; matchingProductIds: string[] }
  >();

  active.forEach((r) => {
    const byAmount = r.basis === 'amount';
    const matched = lines.filter((l) => qtyRuleMatches(r, l));
    const currentTotal = matched.reduce((s, l) => s + (Number(l.lineTotal) || 0), 0);
    const currentUnits = matched.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
    const qty = byAmount ? currentTotal : currentUnits;
    const matchingProductIds = Array.from(new Set(matched.map((l) => l.productId)));
    statsByRule.set(r.id, { qty, currentTotal, currentUnits, matchingProductIds });
  });

  const eligible = active.filter((r) => (statsByRule.get(r.id)?.qty || 0) >= r.minQty);
  const amountByRule = new Map<string, number>();
  const linePercentByProductId: Record<string, number> = {};
  const lineDiscountedTotals = lines.map((l) => Number(l.lineTotal) || 0);

  // 1. Foizli chegirmalar — har bir qatorga eng katta mos foiz
  const eligiblePercent = eligible.filter((r) => getQtyRuleType(r) === 'percent');
  lines.forEach((l, idx) => {
    let best: QtyDiscountRule | null = null;
    eligiblePercent.forEach((r) => {
      if (qtyRuleMatches(r, l) && (!best || r.percent > best.percent)) best = r;
    });
    if (best) {
      const b = best as QtyDiscountRule;
      const disc = ((Number(l.lineTotal) || 0) * b.percent) / 100;
      amountByRule.set(b.id, (amountByRule.get(b.id) || 0) + disc);
      lineDiscountedTotals[idx] = Math.max(0, lineDiscountedTotals[idx] - disc);
      linePercentByProductId[l.productId] = Math.max(linePercentByProductId[l.productId] || 0, b.percent);
    }
  });

  // 2. Qat'iy summali (fixed) chegirmalar — jami summadan oshmasdan
  const eligibleFixed = eligible
    .filter((r) => getQtyRuleType(r) === 'fixed')
    .sort((a, b) => (b.discountValue || 0) - (a.discountValue || 0));
  eligibleFixed.forEach((r) => {
    const remainingMatching = lines.reduce(
      (s, l, idx) => (qtyRuleMatches(r, l) ? s + lineDiscountedTotals[idx] : s),
      0
    );
    const disc = Math.min(remainingMatching, Math.max(0, Number(r.discountValue) || 0));
    if (disc > 0 && remainingMatching > 0) {
      amountByRule.set(r.id, (amountByRule.get(r.id) || 0) + disc);
      const ratio = disc / remainingMatching;
      lines.forEach((l, idx) => {
        if (qtyRuleMatches(r, l)) {
          lineDiscountedTotals[idx] = Math.max(0, lineDiscountedTotals[idx] * (1 - ratio));
        }
      });
    }
  });

  const applied: QtyDiscountApplied[] = [];
  eligible.forEach((r) => {
    const t = getQtyRuleType(r) as 'percent' | 'fixed' | 'bonus';
    const st = statsByRule.get(r.id);
    if (!st) return;
    if (t === 'bonus') {
      const mult = r.minQty > 0 ? Math.floor(st.qty / r.minQty) : 0;
      const bonusQty = Math.min(1000, Math.round(mult * (Number(r.discountValue) || 1) * 100) / 100);
      if (bonusQty > 0) {
        applied.push({
          ruleId: r.id,
          title: r.title,
          badgeLabel: r.badgeLabel,
          percent: 0,
          discountType: 'bonus',
          discountValue: r.discountValue,
          bonusQty,
          bonusProductId: r.bonusProductId,
          bonusProductName: r.bonusProductName,
          basis: r.basis === 'amount' ? 'amount' : 'qty',
          qty: Math.round(st.qty * 100) / 100,
          minQty: r.minQty,
          unitLabel: r.unitLabel,
          amount: 0,
          matchingProductIds: st.matchingProductIds,
        });
      }
      return;
    }
    const amt = Math.round(amountByRule.get(r.id) || 0);
    if (amt > 0) {
      applied.push({
        ruleId: r.id,
        title: r.title,
        badgeLabel: r.badgeLabel,
        percent: t === 'percent' ? r.percent : 0,
        discountType: t,
        discountValue: r.discountValue,
        basis: r.basis === 'amount' ? 'amount' : 'qty',
        qty: Math.round(st.qty * 100) / 100,
        minQty: r.minQty,
        unitLabel: r.unitLabel,
        amount: amt,
        matchingProductIds: st.matchingProductIds,
      });
    }
  });

  const pending: QtyDiscountPending[] = active
    .filter((r) => {
      const st = statsByRule.get(r.id);
      return st && st.qty > 0 && st.qty < r.minQty;
    })
    .map((r) => {
      const st = statsByRule.get(r.id)!;
      const t = getQtyRuleType(r) as 'percent' | 'fixed' | 'bonus';
      const basis: 'qty' | 'amount' = r.basis === 'amount' ? 'amount' : 'qty';
      const missing = Math.round((r.minQty - st.qty) * 100) / 100;
      const referenceUnitPrice = st.currentUnits > 0 ? st.currentTotal / st.currentUnits : 0;
      let estimatedSavings = 0;
      if (t === 'fixed') {
        estimatedSavings = Math.round(Number(r.discountValue) || 0);
      } else if (t === 'bonus') {
        estimatedSavings = Math.round((Number(r.discountValue) || 1) * referenceUnitPrice);
      } else if (basis === 'amount') {
        estimatedSavings = Math.round((r.minQty * r.percent) / 100);
      } else {
        estimatedSavings = Math.round(((st.currentTotal + missing * referenceUnitPrice) * r.percent) / 100);
      }
      return {
        ruleId: r.id,
        title: r.title,
        badgeLabel: r.badgeLabel,
        percent: t === 'percent' ? r.percent : 0,
        discountType: t,
        discountValue: r.discountValue,
        bonusQty: t === 'bonus' ? Number(r.discountValue) || 1 : undefined,
        bonusProductName: r.bonusProductName,
        qty: Math.round(st.qty * 100) / 100,
        minQty: r.minQty,
        missing,
        unitLabel: r.unitLabel,
        basis,
        currentTotal: Math.round(st.currentTotal),
        referenceUnitPrice: Math.round(referenceUnitPrice),
        estimatedSavings: Math.max(0, estimatedSavings),
        progressPercent: Math.max(1, Math.min(99, Math.round((st.qty / r.minQty) * 100))),
        matchingProductIds: st.matchingProductIds,
      };
    })
    .sort((a, b) => b.progressPercent - a.progressPercent || b.estimatedSavings - a.estimatedSavings);

  return {
    total: applied.reduce((s, a) => s + a.amount, 0),
    applied,
    pending,
    linePercentByProductId,
  };
}
