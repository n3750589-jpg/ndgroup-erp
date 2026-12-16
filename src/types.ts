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
  /** Qo'llangan miqdor chegirmalari (server hisoblaydi) */
  appliedQtyDiscounts?: { title: string; percent: number; amount: number }[];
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
  syncedCounts: {
    categories: number;
    products: number;
    units: number;
    brands: number;
    warehouses: number;
    clients: number;
    territories: number;
    priceTypes: number;
  };
  filials: Array<{ name: string; domain: string; prefix: string; filial_id: string }>;
  availablePriceTypes: Array<{ SD_id: string; CS_id?: string; name: string; type?: string; active?: string }>;
  availableWarehouses: Array<{ SD_id: string; CS_id?: string; name: string; active?: string }>;
}


/** Qo'lda kiritiladigan miqdor chegirmasi: masalan, «Semichka 20 kg dan −3%», «Brando 4 korobka dan −3%». */
export interface QtyDiscountRule {
  id: string;
  title: string;
  scope: 'category' | 'brand' | 'product';
  /** category → kategoriya ID; brand → brend nomi (mahsulotdagi brend); product → mahsulot ID */
  targetIds: string[];
  /** Minimal miqdor — mahsulotning o'z birligida (kg, korobka, dona) savatdagi jami */
  minQty: number;
  /** Ko'rsatish uchun birlik: kg, korobka, dona */
  unitLabel: string;
  percent: number;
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

export interface QtyDiscountResult {
  total: number;
  applied: { ruleId: string; title: string; percent: number; qty: number; unitLabel: string; amount: number }[];
  pending: { ruleId: string; title: string; percent: number; qty: number; minQty: number; missing: number; unitLabel: string }[];
}

export function qtyRuleMatches(rule: QtyDiscountRule, line: { productId: string; categoryId?: string; brand?: string }): boolean {
  const ids = rule.targetIds || [];
  if (rule.scope === 'category') return Boolean(line.categoryId && ids.includes(line.categoryId));
  if (rule.scope === 'product') return ids.includes(line.productId);
  const b = String(line.brand || '').trim().toLowerCase();
  return Boolean(b) && ids.some((t) => String(t).trim().toLowerCase() === b);
}

export function isQtyRuleActive(rule: QtyDiscountRule, today: string = new Date().toISOString().slice(0, 10)): boolean {
  if (!rule.active || !(rule.percent > 0) || !(rule.minQty > 0)) return false;
  if (rule.startDate && today < rule.startDate) return false;
  if (rule.endDate && today > rule.endDate) return false;
  return true;
}

/** Savat bo'yicha chegirmani hisoblaydi. Har bir qatorga eng katta mos foiz qo'llanadi (chegirmalar qo'shilib ketmaydi). */
export function calcQtyDiscounts(rules: QtyDiscountRule[], lines: QtyDiscountLine[], today?: string): QtyDiscountResult {
  const active = (rules || []).filter((r) => isQtyRuleActive(r, today));
  const qtyByRule = new Map<string, number>();
  active.forEach((r) => {
    qtyByRule.set(r.id, lines.filter((l) => qtyRuleMatches(r, l)).reduce((s, l) => s + (Number(l.quantity) || 0), 0));
  });
  const eligible = active.filter((r) => (qtyByRule.get(r.id) || 0) >= r.minQty);
  const amountByRule = new Map<string, number>();
  lines.forEach((l) => {
    let best: QtyDiscountRule | null = null;
    eligible.forEach((r) => {
      if (qtyRuleMatches(r, l) && (!best || r.percent > best.percent)) best = r;
    });
    if (best) {
      const b = best as QtyDiscountRule;
      amountByRule.set(b.id, (amountByRule.get(b.id) || 0) + ((Number(l.lineTotal) || 0) * b.percent) / 100);
    }
  });
  const applied = eligible
    .filter((r) => (amountByRule.get(r.id) || 0) > 0)
    .map((r) => ({
      ruleId: r.id,
      title: r.title,
      percent: r.percent,
      qty: qtyByRule.get(r.id) || 0,
      unitLabel: r.unitLabel,
      amount: Math.round(amountByRule.get(r.id) || 0),
    }));
  const pending = active
    .filter((r) => {
      const q = qtyByRule.get(r.id) || 0;
      return q > 0 && q < r.minQty;
    })
    .map((r) => {
      const q = qtyByRule.get(r.id) || 0;
      return { ruleId: r.id, title: r.title, percent: r.percent, qty: q, minQty: r.minQty, missing: Math.round((r.minQty - q) * 100) / 100, unitLabel: r.unitLabel };
    });
  return { total: applied.reduce((s, a) => s + a.amount, 0), applied, pending };
}
