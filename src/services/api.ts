import {
  Branch,
  Category,
  Product,
  Order,
  Courier,
  AuditLog,
  Client,
  StaffMember,
  PaymentRecord,
  AktSverkaEntry,
  Promotion,
  PriceType,
  SystemSettings,
  Territory,
  PartnerBrand,
  TelegramAdminEntry,
  SalesDocConfigStatus,
  AiConfigStatus,
  QtyDiscountRule,
} from '../types';

// In-memory Admin Bearer token (never persisted in localStorage/sessionStorage)
let adminBearerToken: string | null = null;

export function setAdminToken(token: string | null) {
  adminBearerToken = token;
}

export function getAdminToken(): string | null {
  return adminBearerToken;
}

export function getTelegramInitData(): string {
  try {
    if (typeof window !== 'undefined') {
      return (window as any).Telegram?.WebApp?.initData || '';
    }
  } catch {
    // ignore
  }
  return '';
}

export function detectAIStudioPreview(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (window.self === window.top) return false;
    const host = (window.location.hostname || '').toLowerCase();
    const ancestors = Array.from(window.location.ancestorOrigins || []);
    const isAiStudioParent =
      ancestors.some(
        (o) =>
          o.includes('aistudio.google.com') ||
          o.includes('idx.google.com') ||
          o.includes('scf.usercontent.goog')
      ) ||
      (document.referrer || '').toLowerCase().includes('aistudio.google.com');
    return isAiStudioParent || host.startsWith('ais-dev-') || host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

export function getClientQrToken(): string {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('qr')?.trim();
      if (urlToken && /^[a-f0-9]{16,64}$/i.test(urlToken)) {
        localStorage.setItem('ndgroup_qr_token', urlToken);
        return urlToken;
      }
      return localStorage.getItem('ndgroup_qr_token') || '';
    }
  } catch {
    // ignore
  }
  return '';
}

export function getOrCreateClientDeviceId(): string {
  try {
    if (typeof window !== 'undefined') {
      let id = localStorage.getItem('ndgroup_device_id') || '';
      if (!id) {
        id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem('ndgroup_device_id', id);
      }
      return id;
    }
  } catch {
    // ignore
  }
  return 'web_guest';
}

export function resolveMediaUrl(rawUrl?: string): string {
  if (!rawUrl || !rawUrl.trim()) return '';
  return rawUrl.trim();
}

async function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers || {});
  if (adminBearerToken) {
    headers.set('Authorization', `Bearer ${adminBearerToken}`);
  }
  const initData = getTelegramInitData();
  const qrToken = getClientQrToken();
  if (initData) {
    headers.set('X-Telegram-Init-Data', initData);
  } else if (qrToken) {
    headers.set('X-Client-Qr-Token', qrToken);
    headers.set('X-Client-Device-Id', getOrCreateClientDeviceId());
  } else if (detectAIStudioPreview()) {
    headers.set('X-AI-Studio-Preview', '1');
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...options, headers });
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const rawMsg = data?.message ?? data?.error;
    const msg =
      typeof rawMsg === 'string'
        ? rawMsg
        : rawMsg && typeof rawMsg === 'object'
        ? rawMsg.message || rawMsg.error || JSON.stringify(rawMsg)
        : `HTTP ${res.status}`;
    throw new Error(msg || `HTTP ${res.status}`);
  }
  return data as T;
}

// Public discovery (safe bot link for Telegram-only gate)
export async function fetchPublicBotInfo(): Promise<{
  companyName: string;
  badge: string;
  botConfigured: boolean;
  botUsername: string | null;
  botFirstName: string | null;
  hasGuideVideo?: boolean;
}> {
  const res = await fetch('/api/public/bot-info');
  return parseJsonOrThrow(res);
}

export async function fetchClientSavedProfile(): Promise<{
  phone: string;
  name: string;
  lat?: number;
  lng?: number;
  hasGuideVideo?: boolean;
}> {
  const res = await apiFetch('/api/client/profile');
  return parseJsonOrThrow(res);
}

// Admin Auth
export async function adminLogin(login: string, password: string): Promise<{ token: string; user: StaffMember }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  const data = await parseJsonOrThrow<{ token: string; user: StaffMember }>(res);
  setAdminToken(data.token);
  return data;
}

export async function adminLogout(): Promise<void> {
  try {
    await apiFetch('/api/admin/logout', { method: 'POST' });
  } finally {
    setAdminToken(null);
  }
}

export async function fetchAdminMe(): Promise<{ authenticated: boolean; user?: any }> {
  const res = await apiFetch('/api/admin/me');
  return parseJsonOrThrow(res);
}

// Catalog, Branches & Orders
export async function fetchBranches(): Promise<Branch[]> {
  const res = await apiFetch('/api/branches');
  return parseJsonOrThrow(res);
}

export async function fetchCategories(): Promise<Category[]> {
  const res = await apiFetch('/api/categories');
  return parseJsonOrThrow(res);
}

export async function updateCategory(id: string, categoryData: Partial<Category>): Promise<Category> {
  const res = await apiFetch(`/api/categories/${id}`, {
    method: 'PUT',
    body: JSON.stringify(categoryData),
  });
  return parseJsonOrThrow(res);
}

export async function bulkUpdateCategoryVisibility(
  categoryIds: string[],
  isHidden: boolean
): Promise<{ success: boolean; updatedCount: number; categories: Category[] }> {
  const res = await apiFetch('/api/categories/bulk-visibility', {
    method: 'POST',
    body: JSON.stringify({ categoryIds, isHidden }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchProducts(params?: { category?: string; search?: string }): Promise<Product[]> {
  const query = new URLSearchParams();
  if (params?.category) query.append('category', params.category);
  if (params?.search) query.append('search', params.search);
  const res = await apiFetch(`/api/products?${query.toString()}`);
  return parseJsonOrThrow(res);
}

export async function createProduct(productData: Partial<Product>): Promise<Product> {
  const res = await apiFetch('/api/products', {
    method: 'POST',
    body: JSON.stringify(productData),
  });
  return parseJsonOrThrow(res);
}

export async function updateProduct(id: string, productData: Partial<Product>): Promise<Product> {
  const res = await apiFetch(`/api/products/${id}`, {
    method: 'PUT',
    body: JSON.stringify(productData),
  });
  return parseJsonOrThrow(res);
}

export async function bulkUpdateProductVisibility(
  productIds: string[],
  isHidden: boolean
): Promise<{ success: boolean; updatedCount: number; products: Product[] }> {
  const res = await apiFetch('/api/products/bulk-visibility', {
    method: 'POST',
    body: JSON.stringify({ productIds, isHidden }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchOrders(): Promise<Order[]> {
  const res = await apiFetch('/api/orders');
  return parseJsonOrThrow(res);
}

export async function createOrder(orderData: Partial<Order>): Promise<Order> {
  const res = await apiFetch('/api/orders', {
    method: 'POST',
    body: JSON.stringify(orderData),
  });
  return parseJsonOrThrow(res);
}

export async function updateOrderStatus(orderId: string, status: Order['orderStatus']): Promise<Order> {
  const res = await apiFetch(`/api/orders/${orderId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
  return parseJsonOrThrow(res);
}

// B2B Clients API
export async function fetchClients(): Promise<Client[]> {
  const res = await apiFetch('/api/clients');
  return parseJsonOrThrow(res);
}

export async function createClient(clientData: Partial<Client>): Promise<Client> {
  const res = await apiFetch('/api/clients', {
    method: 'POST',
    body: JSON.stringify(clientData),
  });
  return parseJsonOrThrow(res);
}

export async function deleteClient(id: string): Promise<void> {
  const res = await apiFetch(`/api/clients/${id}`, { method: 'DELETE' });
  await parseJsonOrThrow(res);
}

// Staff & Employees API
export async function fetchStaff(): Promise<StaffMember[]> {
  const res = await apiFetch('/api/staff');
  return parseJsonOrThrow(res);
}

export async function createStaff(staffData: Partial<StaffMember>): Promise<StaffMember> {
  const res = await apiFetch('/api/staff', {
    method: 'POST',
    body: JSON.stringify(staffData),
  });
  return parseJsonOrThrow(res);
}

export async function updateStaff(id: string, staffData: Partial<StaffMember>): Promise<StaffMember> {
  const res = await apiFetch(`/api/staff/${id}`, {
    method: 'PUT',
    body: JSON.stringify(staffData),
  });
  return parseJsonOrThrow(res);
}

export async function deleteStaff(id: string): Promise<void> {
  const res = await apiFetch(`/api/staff/${id}`, { method: 'DELETE' });
  await parseJsonOrThrow(res);
}

export async function checkStaffByPhone(_phone: string): Promise<{ isStaff: boolean; staff?: StaffMember }> {
  return { isStaff: false };
}

// Payments / Kassa API
export async function fetchPayments(startDate?: string, endDate?: string): Promise<PaymentRecord[]> {
  const params = new URLSearchParams();
  if (startDate) params.append('startDate', startDate);
  if (endDate) params.append('endDate', endDate);
  const res = await apiFetch(`/api/payments?${params.toString()}`);
  return parseJsonOrThrow(res);
}

export async function createPayment(paymentData: Partial<PaymentRecord>): Promise<PaymentRecord> {
  const res = await apiFetch('/api/payments', {
    method: 'POST',
    body: JSON.stringify(paymentData),
  });
  return parseJsonOrThrow(res);
}

// Akt Sverka API
export async function fetchAktSverka(
  clientId: string,
  startDate?: string,
  endDate?: string
): Promise<{
  client: Client | null;
  startDate: string;
  endDate: string;
  openingBalance: number;
  closingBalance: number;
  totalDebit: number;
  totalCredit: number;
  entries: AktSverkaEntry[];
}> {
  const params = new URLSearchParams({ clientId });
  if (startDate) params.append('startDate', startDate);
  if (endDate) params.append('endDate', endDate);
  const res = await apiFetch(`/api/akt-sverka?${params.toString()}`);
  return parseJsonOrThrow(res);
}

// Promotions API
export async function fetchQtyDiscounts(): Promise<QtyDiscountRule[]> {
  const res = await apiFetch('/api/qty-discounts');
  return parseJsonOrThrow(res);
}

export async function createQtyDiscount(rule: Partial<QtyDiscountRule>): Promise<QtyDiscountRule> {
  const res = await apiFetch('/api/qty-discounts', { method: 'POST', body: JSON.stringify(rule) });
  return parseJsonOrThrow(res);
}

export async function updateQtyDiscount(id: string, rule: Partial<QtyDiscountRule>): Promise<QtyDiscountRule> {
  const res = await apiFetch(`/api/qty-discounts/${id}`, { method: 'PUT', body: JSON.stringify(rule) });
  return parseJsonOrThrow(res);
}

export async function deleteQtyDiscount(id: string): Promise<{ success: boolean }> {
  const res = await apiFetch(`/api/qty-discounts/${id}`, { method: 'DELETE' });
  return parseJsonOrThrow(res);
}

export async function fetchPromotions(): Promise<Promotion[]> {
  const res = await apiFetch('/api/promotions');
  return parseJsonOrThrow(res);
}

export async function createPromotion(promoData: Partial<Promotion>): Promise<Promotion> {
  const res = await apiFetch('/api/promotions', {
    method: 'POST',
    body: JSON.stringify(promoData),
  });
  return parseJsonOrThrow(res);
}

export async function fetchCouriers(): Promise<Courier[]> {
  const res = await apiFetch('/api/couriers');
  return parseJsonOrThrow(res);
}

export async function fetchAnalyticsDashboard(startDate?: string, endDate?: string) {
  const params = new URLSearchParams();
  if (startDate) params.append('startDate', startDate);
  if (endDate) params.append('endDate', endDate);
  const res = await apiFetch(`/api/analytics/dashboard?${params.toString()}`);
  return parseJsonOrThrow(res);
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  const res = await apiFetch('/api/audit-logs');
  return parseJsonOrThrow(res);
}

// Multi-Admin Telegram Bot APIs
export async function fetchTelegramConfig(): Promise<{
  botTokenConfigured: boolean;
  botTokenPrefix: string | null;
  admins: TelegramAdminEntry[];
  customWebAppUrl?: string;
  webAppUrl?: string;
  adminPanelUrl?: string;
  clientQrToken?: string;
  clientQrUrl?: string;
  telegramBotQrUrl?: string;
  guideVideo?: {
    configured: boolean;
    url: string;
    fileId: string;
    fileName: string;
    hasUploadedFile: boolean;
  };
  status: string;
  botInfo?: any;
}> {
  const res = await apiFetch('/api/telegram/config');
  return parseJsonOrThrow(res);
}

export async function saveTelegramConfig(data: {
  botToken?: string;
  admins: TelegramAdminEntry[];
  customWebAppUrl?: string;
}): Promise<any> {
  const res = await apiFetch('/api/telegram/config', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res);
}

export async function regenerateClientQr(): Promise<any> {
  const res = await apiFetch('/api/telegram/qr-regenerate', {
    method: 'POST',
  });
  return parseJsonOrThrow(res);
}

export async function saveTelegramGuideVideo(payload: {
  url?: string;
  fileId?: string;
  videoBase64?: string;
  mimeType?: string;
  fileName?: string;
}): Promise<any> {
  const res = await apiFetch('/api/telegram/guide-video', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function deleteTelegramGuideVideo(): Promise<any> {
  const res = await apiFetch('/api/telegram/guide-video', {
    method: 'DELETE',
  });
  return parseJsonOrThrow(res);
}

export async function resetTelegramConfig(): Promise<any> {
  const res = await apiFetch('/api/telegram/reset', {
    method: 'POST',
  });
  return parseJsonOrThrow(res);
}

export async function sendTelegramTestNotification(
  message?: string
): Promise<{ success: boolean; results?: any[]; error?: string }> {
  const res = await apiFetch('/api/telegram/test-notification', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
  return res.json();
}

// SalesDoctor API V2
export async function fetchSalesDocConfig(): Promise<SalesDocConfigStatus> {
  const res = await apiFetch('/api/salesdoc/config');
  return parseJsonOrThrow(res);
}

export async function connectSalesDoc(payload: {
  baseUrl: string;
  login: string;
  password?: string;
  filialId?: string;
  priceTypeId?: string;
  warehouseId?: string;
}): Promise<{ success: boolean; error?: string; syncWarning?: string; config: SalesDocConfigStatus }> {
  const res = await apiFetch('/api/salesdoc/connect', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function syncSalesDoc(payload?: {
  filialId?: string;
  priceTypeId?: string;
  warehouseId?: string;
}): Promise<{ success: boolean; error?: string; syncWarning?: string; config: SalesDocConfigStatus }> {
  const res = await apiFetch('/api/salesdoc/sync', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  });
  return res.json();
}

export async function syncSalesDocPhotos(): Promise<{
  success: boolean;
  error?: string;
  stats?: { totalWithImages: number; cached: number; newlyDownloaded: number; failed: number };
  config: SalesDocConfigStatus;
}> {
  const res = await apiFetch('/api/salesdoc/sync-photos', {
    method: 'POST',
  });
  return res.json();
}

export async function syncSalesDocDiscounts(): Promise<{
  success: boolean;
  error?: string;
  count?: number;
  bonusesCount?: number;
  note?: string;
  rules?: QtyDiscountRule[];
  config: SalesDocConfigStatus;
}> {
  const res = await apiFetch('/api/salesdoc/sync-discounts', {
    method: 'POST',
  });
  return res.json();
}

export async function fetchSalesForecast(): Promise<any> {
  const res = await apiFetch('/api/ai/sales-forecast', {
    method: 'POST',
  });
  return res.json();
}

export async function generateMarketingCampaign(
  topic: string,
  channel?: string,
  targetAudience?: string
): Promise<any> {
  const res = await apiFetch('/api/ai/marketing-campaign', {
    method: 'POST',
    body: JSON.stringify({ topic, channel, targetAudience }),
  });
  return parseJsonOrThrow(res);
}

export async function posCheckout(data: any): Promise<any> {
  const res = await apiFetch('/api/pos/checkout', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res);
}

// Price Types & Auto Markup APIs
export async function fetchPriceTypes(): Promise<PriceType[]> {
  const res = await apiFetch('/api/price-types');
  return parseJsonOrThrow(res);
}

export async function createPriceType(ptData: Partial<PriceType>): Promise<PriceType> {
  const res = await apiFetch('/api/price-types', {
    method: 'POST',
    body: JSON.stringify(ptData),
  });
  return parseJsonOrThrow(res);
}

export async function updatePriceType(id: string, ptData: Partial<PriceType>): Promise<PriceType> {
  const res = await apiFetch(`/api/price-types/${id}`, {
    method: 'PUT',
    body: JSON.stringify(ptData),
  });
  return parseJsonOrThrow(res);
}

export async function applyPriceMarkup(
  priceCode: string,
  markupPercent: number,
  categoryId?: string
): Promise<{ success: boolean; updatedCount: number; products: Product[] }> {
  const res = await apiFetch('/api/prices/apply-markup', {
    method: 'POST',
    body: JSON.stringify({ priceCode, markupPercent, categoryId }),
  });
  return parseJsonOrThrow(res);
}

export async function updateProductPrices(productId: string, prices: Record<string, number>): Promise<Product> {
  const res = await apiFetch(`/api/products/${productId}/prices`, {
    method: 'PUT',
    body: JSON.stringify({ prices }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchSettings(): Promise<SystemSettings> {
  const res = await apiFetch('/api/settings');
  return parseJsonOrThrow(res);
}

export async function updateSettings(settingsData: Partial<SystemSettings>): Promise<SystemSettings> {
  const res = await apiFetch('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settingsData),
  });
  return parseJsonOrThrow(res);
}

export async function askAdminAi(prompt: string): Promise<{ text: string }> {
  const res = await apiFetch('/api/admin/ai-assistant', {
    method: 'POST',
    body: JSON.stringify({ prompt }),
  });
  return res.json();
}

export async function askAIAssistant(prompt: string): Promise<{ replyText: string; createdOrder?: Order }> {
  const res = await apiFetch('/api/admin/ai-assistant', {
    method: 'POST',
    body: JSON.stringify({ prompt }),
  });
  const data = await res.json();
  return { replyText: data.text || data.error || '' };
}

export async function askClientAiConsultant(payload: {
  message: string;
  branchId?: string;
  cart?: Array<{ productId: string; quantity: number }>;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{ text: string; recommendedProducts: Product[] }> {
  const res = await apiFetch('/api/client/ai-consultant', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

// AI kaliti (admin). Kalitning o'zi serverda qoladi, bu yerga faqat holat qaytadi.
export async function fetchAiConfig(): Promise<AiConfigStatus> {
  const res = await apiFetch('/api/ai-config');
  return parseJsonOrThrow(res);
}

export async function saveAiConfig(payload: { apiKey?: string; model?: string }): Promise<AiConfigStatus> {
  const res = await apiFetch('/api/ai-config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function deleteAiConfig(): Promise<AiConfigStatus> {
  const res = await apiFetch('/api/ai-config', { method: 'DELETE' });
  return parseJsonOrThrow(res);
}

export async function testAiConfig(): Promise<{ ok: boolean; reply?: string; error?: string; status?: AiConfigStatus }> {
  const res = await apiFetch('/api/ai-config/test', { method: 'POST' });
  return parseJsonOrThrow(res);
}

// Territories API
export async function fetchTerritories(): Promise<Territory[]> {
  const res = await apiFetch('/api/territories');
  return parseJsonOrThrow(res);
}

export async function createTerritory(data: Partial<Territory>): Promise<Territory> {
  const res = await apiFetch('/api/territories', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res);
}

export async function updateTerritory(id: string, data: Partial<Territory>): Promise<Territory> {
  const res = await apiFetch(`/api/territories/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res);
}

export async function deleteTerritory(id: string): Promise<void> {
  const res = await apiFetch(`/api/territories/${id}`, { method: 'DELETE' });
  await parseJsonOrThrow(res);
}

export async function resetDatabaseExceptProducts(): Promise<{
  success: boolean;
  message: string;
  remainingProductsCount: number;
}> {
  const res = await apiFetch('/api/admin/reset-database-except-products', {
    method: 'POST',
  });
  return parseJsonOrThrow(res);
}

// Partner Brands API
export async function fetchPartnerBrands(): Promise<PartnerBrand[]> {
  const res = await apiFetch('/api/partner-brands');
  return parseJsonOrThrow(res);
}

export async function createPartnerBrand(data: Partial<PartnerBrand>): Promise<PartnerBrand> {
  const res = await apiFetch('/api/partner-brands', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res);
}

export async function updatePartnerBrand(id: string, data: Partial<PartnerBrand>): Promise<PartnerBrand> {
  const res = await apiFetch(`/api/partner-brands/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res);
}

export async function deletePartnerBrand(id: string): Promise<void> {
  const res = await apiFetch(`/api/partner-brands/${id}`, { method: 'DELETE' });
  await parseJsonOrThrow(res);
}
