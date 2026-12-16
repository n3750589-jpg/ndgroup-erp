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
