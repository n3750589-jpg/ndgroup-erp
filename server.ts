import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import net from 'net';
import { GoogleGenAI, Type } from '@google/genai';
import {
  INITIAL_BRANCHES,
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_ORDERS,
  INITIAL_USER,
  INITIAL_COURIERS,
  INITIAL_AUDIT_LOGS,
  INITIAL_INVENTORY_MOVEMENTS,
  INITIAL_CLIENTS,
  INITIAL_STAFF,
  INITIAL_PAYMENTS,
  INITIAL_PROMOTIONS,
  INITIAL_PRICE_TYPES,
} from './src/data/mockData.js';
import {
  Branch,
  Category,
  Order,
  Product,
  AuditLog,
  InventoryMovement,
  Client,
  StaffMember,
  PaymentRecord,
  Promotion,
  AktSverkaEntry,
  PriceType,
  SystemSettings,
  Territory,
  PartnerBrand,
  TelegramAdminEntry,
  SalesDocConfigStatus,
  SalesDocBonusItem,
  AiProviderId,
  AiConfigStatus,
  QtyDiscountRule,
  QtyDiscountType,
  calcQtyDiscounts,
  isQtyRuleActive,
  getQtyRuleType,
  formatUzs,
} from './src/types.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// --- SECURITY HELPERS: PASSWORD HASHING & ADMIN SESSIONS --- //
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

interface AdminSession {
  token: string;
  staffId: string;
  login: string;
  name: string;
  role: string;
  expiresAt: number;
}

const adminSessions = new Map<string, AdminSession>();
const staffPasswordHashes = new Map<string, string>();

// Mutable In-Memory ERP Database State (Zero fake sample data)
let branches: Branch[] = [...INITIAL_BRANCHES];
let categories: Category[] = [...INITIAL_CATEGORIES];
let products: Product[] = [...INITIAL_PRODUCTS];
let priceTypes: PriceType[] = [...INITIAL_PRICE_TYPES];
let orders: Order[] = [...INITIAL_ORDERS];
let couriers = [...INITIAL_COURIERS];
let auditLogs: AuditLog[] = [...INITIAL_AUDIT_LOGS];
let inventoryMovements: InventoryMovement[] = [...INITIAL_INVENTORY_MOVEMENTS];
let userProfile = { ...INITIAL_USER };
let clients: Client[] = [...INITIAL_CLIENTS];
let staffMembers: StaffMember[] = INITIAL_STAFF.map((s) => ({ ...s }));
let payments: PaymentRecord[] = [...INITIAL_PAYMENTS];
let promotions: Promotion[] = [...INITIAL_PROMOTIONS];
let posReceipts: any[] = [];
let territories: Territory[] = [];
let partnerBrands: PartnerBrand[] = [];
// Admin qo'lda kiritadigan miqdor chegirmalari (masalan: Semichka 20 kg dan −3%)
let qtyDiscountRules: QtyDiscountRule[] = [];
// Admin paneldan kiritilgan AI kaliti (provayder avtomatik aniqlanadi). Kalit mijozga hech qachon yuborilmaydi.
let aiConfig: {
  apiKey: string;
  provider: AiProviderId | null;
  model: string;
  verifiedAt: string | null;
  lastError: string | null;
} = { apiKey: '', provider: null, model: '', verifiedAt: null, lastError: null };

// Initialize hashed password for initial administrator
staffPasswordHashes.set('st_admin_1', hashPassword(process.env.ADMIN_PASSCODE || '123'));

function sanitizeStaff(st: StaffMember): StaffMember {
  const { password: _ignored, ...rest } = st;
  return rest;
}

let systemSettings: SystemSettings = {
  minOrderAmountClient: 50000,
  minOrderAmountAgent: 100000,
  isGeolocationRequiredForClient: true,
  checkoutNoticeEnabled: true,
  checkoutNoticeText:
    "Buyurtma berish shartlari:\n• Mahsulot, narx va qoldiq bilan tanishib chiqdingiz.\n• Yetkazib berish va hisob-kitob kelishilgan tartibda amalga oshiriladi.",
  companyName: 'Namdistribution group',
  companyInfoText:
    "Namangan va vodiy bo'ylab ulgurji savdo hamda tezkor distributsiya xizmati. Sifatli mahsulotlarni to'g'ridan-to'g'ri ombordan qulay narxlarda yetkazib beramiz.",
  contactPhone: '+998 99 362 31 33',
  territories,
};

// Non-secret ERP catalog/order cache so synced SalesDoctor products & photos survive server restarts
const DATA_DIR = path.join(process.cwd(), '.data');
const CATALOG_CACHE_PATH = path.join(DATA_DIR, 'catalog-cache.json');
const SD_PHOTOS_DIR = path.join(DATA_DIR, 'sd-photos');
const GUIDE_VIDEO_PATH = path.join(DATA_DIR, 'bot-guide-video.bin');
const TURSO_GUIDE_VIDEO_KEY = 'bot_guide_video';

function ensureSdPhotosDir() {
  if (!fs.existsSync(SD_PHOTOS_DIR)) {
    fs.mkdirSync(SD_PHOTOS_DIR, { recursive: true });
  }
}

function isValidSalesDocImageId(id: string): boolean {
  return Boolean(
    id &&
      id.length <= 160 &&
      !id.includes('..') &&
      /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*$/.test(id)
  );
}

function resolveSdPhotoCachePath(fileName: string): string | null {
  if (!isValidSalesDocImageId(fileName)) return null;
  const baseDir = path.resolve(SD_PHOTOS_DIR);
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function detectImageMimeType(buf: Buffer): string | null {
  if (!buf || buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF8
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function readCachedSdPhoto(fileName: string): { buffer: Buffer; mimeType: string } | null {
  const filePath = resolveSdPhotoCachePath(fileName);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const buf = fs.readFileSync(filePath);
    const mimeType = detectImageMimeType(buf);
    if (!mimeType) return null;
    return { buffer: buf, mimeType };
  } catch {
    return null;
  }
}

const tursoCachedPhotoIds = new Set<string>();
const knownMissingSdPhotoIds = new Set<string>();
const missingSdPhotoCache = new Map<string, number>();
const MISSING_SD_PHOTO_TTL_MS = 6 * 60 * 60 * 1000;
const inflightSdPhotoFetches = new Map<string, Promise<{ buffer: Buffer; mimeType: string } | null>>();

function getUrlPhotoCacheKey(imageUrl: string): string {
  return `url_${crypto.createHash('sha256').update(imageUrl.trim()).digest('hex').slice(0, 32)}.bin`;
}

function isSdPhotoLocallyOrTursoCached(cacheKey: string): boolean {
  if (!cacheKey) return false;
  if (tursoCachedPhotoIds.has(cacheKey)) return true;
  const filePath = resolveSdPhotoCachePath(cacheKey);
  return Boolean(filePath && fs.existsSync(filePath));
}

function isSdPhotoMarkedMissing(cacheKey: string): boolean {
  if (!cacheKey) return false;
  if (isSdPhotoLocallyOrTursoCached(cacheKey)) {
    knownMissingSdPhotoIds.delete(cacheKey);
    missingSdPhotoCache.delete(cacheKey);
    return false;
  }
  if (knownMissingSdPhotoIds.has(cacheKey)) return true;
  const failedAt = missingSdPhotoCache.get(cacheKey);
  if (!failedAt) return false;
  if (Date.now() - failedAt < MISSING_SD_PHOTO_TTL_MS) return true;
  missingSdPhotoCache.delete(cacheKey);
  return false;
}

function markSdPhotoMissing(cacheKey: string) {
  if (!cacheKey || isSdPhotoLocallyOrTursoCached(cacheKey)) return;
  missingSdPhotoCache.set(cacheKey, Date.now());
  knownMissingSdPhotoIds.add(cacheKey);
}

function extractPhotoCacheKeyFromProductImage(img?: string): string {
  if (!img || !img.startsWith('/api/salesdoc/photo')) return '';
  try {
    const parsed = new URL(img, 'http://localhost');
    const id = parsed.searchParams.get('imageID')?.trim() || '';
    if (id && isValidSalesDocImageId(id)) return id;
    const rawUrl = parsed.searchParams.get('imageUrl')?.trim() || '';
    if (rawUrl) return getUrlPhotoCacheKey(rawUrl);
  } catch {
    // ignore
  }
  return '';
}

function resolveProductImageForResponse(p: Product): string {
  const img = String(p.image || '');
  if (!img.startsWith('/api/salesdoc/photo')) return img;
  const key = extractPhotoCacheKeyFromProductImage(img);
  if (key && isSdPhotoMarkedMissing(key)) {
    return '';
  }
  return img;
}

function seedMissingSdPhotosFromLoadedCatalog() {
  if (!salesDocState.lastSyncAt || !salesDocState.lastPhotoSyncError) return;
  if (!/topilmadi|yuklab bo'lmadi|not found/i.test(salesDocState.lastPhotoSyncError)) return;
  for (const p of products) {
    const key = extractPhotoCacheKeyFromProductImage(p.image);
    if (key && !isSdPhotoLocallyOrTursoCached(key)) {
      knownMissingSdPhotoIds.add(key);
    }
  }
}

function writeCachedSdPhoto(fileName: string, buf: Buffer): boolean {
  const mimeType = detectImageMimeType(buf);
  if (!mimeType || buf.length < 64 || buf.length > 8 * 1024 * 1024) return false;
  const filePath = resolveSdPhotoCachePath(fileName);
  if (!filePath) return false;
  try {
    ensureSdPhotosDir();
    fs.writeFileSync(filePath, buf);
    knownMissingSdPhotoIds.delete(fileName);
    missingSdPhotoCache.delete(fileName);
    if (isTursoConfigured()) {
      tursoCachedPhotoIds.add(fileName);
      queueTursoWrite(() => writeSdPhotoToTurso(fileName, mimeType, buf));
    }
    return true;
  } catch {
    return false;
  }
}

function extractImageIdFromProduct(p: Product): string {
  if (p.salesDocImageId && isValidSalesDocImageId(p.salesDocImageId)) {
    return p.salesDocImageId;
  }
  if (p.image && p.image.startsWith('/api/salesdoc/photo')) {
    try {
      const parsed = new URL(p.image, 'http://localhost');
      const id = parsed.searchParams.get('imageID')?.trim() || '';
      if (isValidSalesDocImageId(id)) return id;
    } catch {
      // ignore
    }
  }
  return '';
}

function countSalesDocPhotoStats(): { cachedPhotosCount: number; totalPhotoProductsCount: number } {
  let cachedPhotosCount = 0;
  let totalPhotoProductsCount = 0;
  for (const p of products) {
    const imgId = extractImageIdFromProduct(p);
    if (imgId) {
      totalPhotoProductsCount += 1;
      const filePath = resolveSdPhotoCachePath(imgId);
      if ((filePath && fs.existsSync(filePath)) || tursoCachedPhotoIds.has(imgId)) {
        cachedPhotosCount += 1;
      }
    } else if (p.image && (p.image.startsWith('data:image/') || p.image.startsWith('http'))) {
      totalPhotoProductsCount += 1;
      cachedPhotosCount += 1;
    }
  }
  return { cachedPhotosCount, totalPhotoProductsCount };
}

// --- TURSO (LIBSQL) CLOUD DATABASE PERSISTENCE --- //
function getTursoHttpEndpoint(): string {
  const raw = (process.env.TURSO_DATABASE_URL || '').trim();
  if (!raw) return '';
  const httpStr = raw.replace(/^libsql:\/\//i, 'https://').replace(/\/+$/, '');
  try {
    const parsed = new URL(httpStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return `${parsed.origin}/v2/pipeline`;
  } catch {
    return '';
  }
}

function isTursoConfigured(): boolean {
  return Boolean(getTursoHttpEndpoint() && (process.env.TURSO_AUTH_TOKEN || '').trim());
}

type TursoArg = { type: 'text'; value: string } | { type: 'null' };

async function tursoPipeline(
  statements: Array<{ sql: string; args?: TursoArg[] }>
): Promise<Array<{ cols: string[]; rows: Array<Array<string | null>> }>> {
  const endpoint = getTursoHttpEndpoint();
  const token = (process.env.TURSO_AUTH_TOKEN || '').trim();
  if (!endpoint || !token) {
    throw new Error('Turso database is not configured.');
  }

  const requests: any[] = statements.map((s) => ({
    type: 'execute',
    stmt: {
      sql: s.sql,
      ...(s.args && s.args.length > 0 ? { args: s.args } : {}),
    },
  }));
  requests.push({ type: 'close' });

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ requests }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Turso HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const json: any = await res.json();
  const out: Array<{ cols: string[]; rows: Array<Array<string | null>> }> = [];
  for (const r of json?.results || []) {
    if (r?.type === 'error') {
      throw new Error(r?.error?.message || 'Turso SQL error');
    }
    if (r?.type === 'ok' && r?.response?.type === 'execute') {
      const execRes = r.response.result || {};
      const cols = Array.isArray(execRes.cols) ? execRes.cols.map((c: any) => String(c.name || '')) : [];
      const rows = Array.isArray(execRes.rows)
        ? execRes.rows.map((row: any[]) =>
            row.map((cell: any) => (cell?.type === 'null' || cell?.value === undefined ? null : String(cell.value)))
          )
        : [];
      out.push({ cols, rows });
    }
  }
  return out;
}

let tursoSchemaReady = false;
async function ensureTursoSchema(): Promise<boolean> {
  if (!isTursoConfigured()) return false;
  if (tursoSchemaReady) return true;
  await tursoPipeline([
    {
      sql: `CREATE TABLE IF NOT EXISTS erp_kv (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS sd_photos (
        image_id TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    },
  ]);
  tursoSchemaReady = true;
  return true;
}

let tursoWriteQueue: Promise<void> = Promise.resolve();
function queueTursoWrite(task: () => Promise<void>) {
  tursoWriteQueue = tursoWriteQueue
    .then(task)
    .catch((err) => console.warn('Turso background write warning:', err?.message || err));
}

function buildStateSnapshotEntries(): Array<[string, any]> {
  return [
    ['branches', branches],
    ['categories', categories],
    ['products', products],
    ['priceTypes', priceTypes],
    ['clients', clients],
    ['territories', territories],
    ['orders', orders],
    ['payments', payments],
    ['promotions', promotions],
    ['partnerBrands', partnerBrands],
    ['qtyDiscountRules', qtyDiscountRules],
    ['aiConfig', aiConfig],
    [
      'systemSettings',
      {
        minOrderAmountClient: systemSettings.minOrderAmountClient,
        minOrderAmountAgent: systemSettings.minOrderAmountAgent,
        isGeolocationRequiredForClient: systemSettings.isGeolocationRequiredForClient,
        checkoutNoticeEnabled: systemSettings.checkoutNoticeEnabled,
        checkoutNoticeText: systemSettings.checkoutNoticeText,
        companyName: systemSettings.companyName,
        companyInfoText: systemSettings.companyInfoText,
        contactPhone: systemSettings.contactPhone,
      },
    ],
    [
      'salesDocMeta',
      {
        baseUrl: salesDocState.baseUrl,
        filialId: salesDocState.filialId,
        filialName: salesDocState.filialName,
        priceTypeId: salesDocState.priceTypeId,
        priceTypeName: salesDocState.priceTypeName,
        warehouseId: salesDocState.warehouseId,
        warehouseName: salesDocState.warehouseName,
        filials: salesDocState.filials,
        lastSyncAt: salesDocState.lastSyncAt,
        lastSyncError: salesDocState.lastSyncError,
        lastPhotoSyncError: salesDocState.lastPhotoSyncError,
        missingPhotoIds: Array.from(knownMissingSdPhotoIds).slice(0, 500),
        lastDiscountSyncAt: salesDocState.lastDiscountSyncAt,
        lastDiscountSyncNote: salesDocState.lastDiscountSyncNote,
        bonuses: salesDocState.bonuses,
        syncedCounts: salesDocState.syncedCounts,
        availablePriceTypes: salesDocState.availablePriceTypes,
        availableWarehouses: salesDocState.availableWarehouses,
      },
    ],
    [
      'telegramMeta',
      {
        admins: telegramAdmins,
        customWebAppUrl: CUSTOM_WEB_APP_URL,
        clientQrToken: CLIENT_QR_TOKEN,
        guideVideoUrl: GUIDE_VIDEO_URL,
        guideVideoFileId: GUIDE_VIDEO_FILE_ID,
        guideVideoMimeType: GUIDE_VIDEO_MIME_TYPE,
        guideVideoFileName: GUIDE_VIDEO_FILE_NAME,
        hasUploadedGuideVideo: HAS_UPLOADED_GUIDE_VIDEO,
      },
    ],
    ['telegramUserProfiles', Array.from(telegramUserProfiles.entries()).slice(-1500)],
  ];
}

async function persistStateToTurso() {
  if (!isTursoConfigured()) return;
  await ensureTursoSchema();
  const now = new Date().toISOString();
  const entries = buildStateSnapshotEntries();
  const statements = entries.map(([key, value]) => ({
    sql: `INSERT INTO erp_kv (key, value_json, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [
      { type: 'text' as const, value: key },
      { type: 'text' as const, value: JSON.stringify(value) },
      { type: 'text' as const, value: now },
    ],
  }));
  await tursoPipeline(statements);
}

async function writeSdPhotoToTurso(imageID: string, mimeType: string, buf: Buffer) {
  if (!isTursoConfigured() || !isValidSalesDocImageId(imageID)) return;
  await ensureTursoSchema();
  const now = new Date().toISOString();
  await tursoPipeline([
    {
      sql: `INSERT INTO sd_photos (image_id, mime_type, data_base64, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(image_id) DO UPDATE SET mime_type = excluded.mime_type, data_base64 = excluded.data_base64, updated_at = excluded.updated_at`,
      args: [
        { type: 'text', value: imageID },
        { type: 'text', value: mimeType },
        { type: 'text', value: buf.toString('base64') },
        { type: 'text', value: now },
      ],
    },
  ]);
}

async function readSdPhotoFromTurso(imageID: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!isTursoConfigured() || !isValidSalesDocImageId(imageID)) return null;
  try {
    await ensureTursoSchema();
    const res = await tursoPipeline([
      {
        sql: 'SELECT mime_type, data_base64 FROM sd_photos WHERE image_id = ? LIMIT 1',
        args: [{ type: 'text', value: imageID }],
      },
    ]);
    const row = res[0]?.rows?.[0];
    if (!row || !row[1]) return null;
    const buf = Buffer.from(row[1], 'base64');
    const detected = detectImageMimeType(buf);
    if (!detected) return null;
    try {
      ensureSdPhotosDir();
      const filePath = resolveSdPhotoCachePath(imageID);
      if (filePath) fs.writeFileSync(filePath, buf);
    } catch {
      // ignore local disk write errors
    }
    tursoCachedPhotoIds.add(imageID);
    return { buffer: buf, mimeType: detected };
  } catch {
    return null;
  }
}

const PURCHASE_PRICE_NAME_RE =
  /келиш|приход|закуп|себестоим|кирим|таннарх|kelish|prixod|kirim|tannarx|zakup|purchase|cost\s*price|incoming/i;
const PREFERRED_SALE_NAME_RE = /асосий|основн|asosiy|main|base|default/i;

function isPurchasePriceType(
  pt:
    | {
        type?: string;
        name?: string;
        nameUz?: string;
        description?: string;
        code?: string;
        SD_id?: string | number;
        salesDocId?: string;
      }
    | null
    | undefined
): boolean {
  if (!pt) return false;
  const t = String(pt.type || '').trim().toLowerCase();
  if (t === 'purchase' || t === 'cost' || t === 'buy' || t === 'incoming') return true;
  if (t === 'sale' || t === 'sell' || t === 'retail' || t === 'wholesale') {
    return PURCHASE_PRICE_NAME_RE.test(String(pt.name || pt.nameUz || ''));
  }
  return PURCHASE_PRICE_NAME_RE.test(`${pt.name || ''} ${pt.nameUz || ''} ${pt.description || ''}`);
}

function getPurchasePriceKeySet(
  sdPriceTypes: Array<{ SD_id: string; name?: string; type?: string }> = salesDocState.availablePriceTypes,
  erpPriceTypes: PriceType[] = priceTypes
): Set<string> {
  const keys = new Set<string>();
  for (const pt of sdPriceTypes || []) {
    if (isPurchasePriceType(pt) && pt.SD_id !== undefined && pt.SD_id !== null && String(pt.SD_id) !== '') {
      keys.add(`sd_${String(pt.SD_id)}`);
    }
  }
  for (const pt of erpPriceTypes || []) {
    if (isPurchasePriceType(pt)) {
      if (pt.code) keys.add(String(pt.code));
      if (pt.salesDocId) keys.add(`sd_${String(pt.salesDocId)}`);
    }
  }
  return keys;
}

function pickPreferredSalePriceType<T extends { SD_id: string | number; name?: string; type?: string }>(
  list: T[],
  requestedId?: string
): T | undefined {
  const saleList = (list || []).filter((pt) => !isPurchasePriceType(pt));
  if (saleList.length === 0) return undefined;
  const req = String(requestedId || '').trim();
  if (req) {
    const exact = saleList.find((pt) => String(pt.SD_id) === req);
    if (exact) return exact;
  }
  return (
    saleList.find(
      (pt) => String(pt.type || '').toLowerCase() === 'sale' && PREFERRED_SALE_NAME_RE.test(String(pt.name || ''))
    ) ||
    saleList.find((pt) => String(pt.type || '').toLowerCase() === 'sale') ||
    saleList.find((pt) => PREFERRED_SALE_NAME_RE.test(String(pt.name || ''))) ||
    saleList[0]
  );
}

function sanitizeLoadedCatalogPrices() {
  if (salesDocState.availablePriceTypes.length > 0) {
    const picked = pickPreferredSalePriceType(salesDocState.availablePriceTypes, salesDocState.priceTypeId);
    if (picked) {
      salesDocState.priceTypeId = String(picked.SD_id);
      salesDocState.priceTypeName = picked.name || salesDocState.priceTypeName;
    } else {
      salesDocState.priceTypeId = '';
      salesDocState.priceTypeName = '';
    }
  }

  const purchaseKeys = getPurchasePriceKeySet();
  const currentDefaultPt = priceTypes.find((pt) => pt.isDefaultClientPrice);
  if (currentDefaultPt && isPurchasePriceType(currentDefaultPt)) {
    currentDefaultPt.isDefaultClientPrice = false;
    const fallbackPt =
      priceTypes.find(
        (pt) =>
          !isPurchasePriceType(pt) &&
          salesDocState.priceTypeId &&
          (pt.salesDocId === salesDocState.priceTypeId || pt.code === `sd_${salesDocState.priceTypeId}`)
      ) || priceTypes.find((pt) => !isPurchasePriceType(pt));
    if (fallbackPt) fallbackPt.isDefaultClientPrice = true;
  }

  const activeDefaultPt = priceTypes.find((pt) => pt.isDefaultClientPrice && !isPurchasePriceType(pt));
  const defaultClientKey =
    salesDocState.priceTypeId && !purchaseKeys.has(`sd_${salesDocState.priceTypeId}`)
      ? `sd_${salesDocState.priceTypeId}`
      : activeDefaultPt?.code || '';

  if (!defaultClientKey && purchaseKeys.size === 0) return;

  const purchaseKeyArr = Array.from(purchaseKeys);
  let sanitizedPollutedCount = 0;

  for (const p of products) {
    const pricesObj = p.prices && typeof p.prices === 'object' ? p.prices : {};
    const defaultVal = defaultClientKey ? Number(pricesObj[defaultClientKey]) : NaN;
    const cur = Number(p.price) || 0;
    const curMatchesPurchaseKey = cur > 0 && purchaseKeyArr.some((pk) => Number(pricesObj[pk]) === cur);
    const curMatchesSdCost = cur > 0 && Boolean(p.salesDocId) && Number(p.costPrice) > 0 && Number(p.costPrice) === cur;

    if (Number.isFinite(defaultVal) && defaultVal > 0) {
      if (cur !== defaultVal && (cur <= 0 || curMatchesPurchaseKey || curMatchesSdCost)) {
        p.price = defaultVal;
      }
    } else if (curMatchesPurchaseKey || curMatchesSdCost) {
      p.price = 0;
      if (p.discountPrice !== undefined && Number(p.discountPrice) > 0) {
        delete (p as any).discountPrice;
      }
      sanitizedPollutedCount++;
    }
  }

  if (sanitizedPollutedCount > 0) {
    const label = salesDocState.priceTypeName || activeDefaultPt?.nameUz || salesDocState.priceTypeId || 'Asosiy sotuv narxi';
    salesDocState.lastSyncError = `Oxirgi sinxronizatsiyada «${label}» yuklanmagani sababli ${sanitizedPollutedCount} ta mahsulotda kirim (prixod) narxi ko'rsatilishi bloklandi. Sotuv narxlarini tiklash uchun SalesDoctor bilan ulanib qayta sinxronlang.`;
  }
}

function applySavedSnapshot(parsed: Record<string, any>) {
  if (Array.isArray(parsed.branches)) branches = parsed.branches;
  if (Array.isArray(parsed.categories)) categories = parsed.categories;
  if (Array.isArray(parsed.products)) products = parsed.products;
  if (Array.isArray(parsed.priceTypes)) priceTypes = parsed.priceTypes;
  if (Array.isArray(parsed.clients)) clients = parsed.clients;
  if (Array.isArray(parsed.territories)) {
    territories = parsed.territories;
    systemSettings.territories = parsed.territories;
  }
  if (Array.isArray(parsed.orders)) orders = parsed.orders;
  if (Array.isArray(parsed.payments)) payments = parsed.payments;
  if (Array.isArray(parsed.promotions)) promotions = parsed.promotions;
  if (Array.isArray(parsed.partnerBrands)) partnerBrands = parsed.partnerBrands;
  if (Array.isArray(parsed.qtyDiscountRules)) qtyDiscountRules = parsed.qtyDiscountRules;
  refineAutoSyncedDiscountScopes();
  if (parsed.aiConfig && typeof parsed.aiConfig === 'object' && typeof parsed.aiConfig.apiKey === 'string') {
    aiConfig = {
      apiKey: parsed.aiConfig.apiKey,
      provider: parsed.aiConfig.provider || null,
      model: typeof parsed.aiConfig.model === 'string' ? parsed.aiConfig.model : '',
      verifiedAt: parsed.aiConfig.verifiedAt || null,
      lastError: parsed.aiConfig.lastError || null,
    };
  }
  if (parsed.systemSettings && typeof parsed.systemSettings === 'object') {
    systemSettings = { ...systemSettings, ...parsed.systemSettings, territories };
    // Eski namuna raqam (+998 90 123 45 67) haqiqiy savdo bo'limi raqamiga almashtiriladi
    if (!systemSettings.contactPhone || /^\+?998\s?90\s?123\s?45\s?67$/.test(String(systemSettings.contactPhone).trim())) {
      systemSettings.contactPhone = '+998 99 362 31 33';
    }
  }
  if (parsed.salesDocMeta && typeof parsed.salesDocMeta === 'object') {
    if (typeof parsed.salesDocMeta.baseUrl === 'string' && parsed.salesDocMeta.baseUrl && !salesDocState.baseUrl) {
      try {
        salesDocState.baseUrl = validateSalesDocBaseUrl(parsed.salesDocMeta.baseUrl);
      } catch {
        // ignore invalid URL
      }
    }
    if (typeof parsed.salesDocMeta.filialId === 'string' && !salesDocState.filialId) {
      salesDocState.filialId = parsed.salesDocMeta.filialId;
    }
    if (typeof parsed.salesDocMeta.filialName === 'string') salesDocState.filialName = parsed.salesDocMeta.filialName;
    if (typeof parsed.salesDocMeta.priceTypeId === 'string') salesDocState.priceTypeId = parsed.salesDocMeta.priceTypeId;
    if (typeof parsed.salesDocMeta.priceTypeName === 'string') salesDocState.priceTypeName = parsed.salesDocMeta.priceTypeName;
    if (typeof parsed.salesDocMeta.warehouseId === 'string') salesDocState.warehouseId = parsed.salesDocMeta.warehouseId;
    if (typeof parsed.salesDocMeta.warehouseName === 'string') salesDocState.warehouseName = parsed.salesDocMeta.warehouseName;
    if (Array.isArray(parsed.salesDocMeta.filials)) salesDocState.filials = parsed.salesDocMeta.filials;
    if (parsed.salesDocMeta.lastSyncAt) salesDocState.lastSyncAt = parsed.salesDocMeta.lastSyncAt;
    if (parsed.salesDocMeta.lastSyncError !== undefined) {
      salesDocState.lastSyncError = parsed.salesDocMeta.lastSyncError;
    }
    if (parsed.salesDocMeta.lastPhotoSyncError !== undefined) {
      salesDocState.lastPhotoSyncError = parsed.salesDocMeta.lastPhotoSyncError;
    }
    if (Array.isArray(parsed.salesDocMeta.missingPhotoIds)) {
      for (const mid of parsed.salesDocMeta.missingPhotoIds) {
        if (typeof mid === 'string' && mid.trim()) {
          knownMissingSdPhotoIds.add(mid.trim());
        }
      }
    }
    if (parsed.salesDocMeta.lastDiscountSyncAt !== undefined) {
      salesDocState.lastDiscountSyncAt = parsed.salesDocMeta.lastDiscountSyncAt;
    }
    if (parsed.salesDocMeta.lastDiscountSyncNote !== undefined) {
      salesDocState.lastDiscountSyncNote = parsed.salesDocMeta.lastDiscountSyncNote;
    }
    if (Array.isArray(parsed.salesDocMeta.bonuses)) {
      salesDocState.bonuses = parsed.salesDocMeta.bonuses;
    }
    if (parsed.salesDocMeta.syncedCounts) {
      salesDocState.syncedCounts = { ...salesDocState.syncedCounts, ...parsed.salesDocMeta.syncedCounts };
    }
    if (Array.isArray(parsed.salesDocMeta.availablePriceTypes)) {
      salesDocState.availablePriceTypes = parsed.salesDocMeta.availablePriceTypes;
    }
    if (Array.isArray(parsed.salesDocMeta.availableWarehouses)) {
      salesDocState.availableWarehouses = parsed.salesDocMeta.availableWarehouses;
    }
  }
  sanitizeLoadedCatalogPrices();
  if (parsed.telegramMeta && typeof parsed.telegramMeta === 'object') {
    if (Array.isArray(parsed.telegramMeta.admins) && parsed.telegramMeta.admins.length > 0 && telegramAdmins.length === 0) {
      telegramAdmins = parsed.telegramMeta.admins;
    }
    if (typeof parsed.telegramMeta.customWebAppUrl === 'string' && !process.env.APP_URL && !CUSTOM_WEB_APP_URL) {
      CUSTOM_WEB_APP_URL = parsed.telegramMeta.customWebAppUrl;
    }
    if (typeof parsed.telegramMeta.clientQrToken === 'string' && /^[a-f0-9]{16,64}$/i.test(parsed.telegramMeta.clientQrToken)) {
      CLIENT_QR_TOKEN = parsed.telegramMeta.clientQrToken;
    }
    if (typeof parsed.telegramMeta.guideVideoUrl === 'string') {
      GUIDE_VIDEO_URL = parsed.telegramMeta.guideVideoUrl;
    }
    if (typeof parsed.telegramMeta.guideVideoFileId === 'string') {
      GUIDE_VIDEO_FILE_ID = parsed.telegramMeta.guideVideoFileId;
    }
    if (typeof parsed.telegramMeta.guideVideoMimeType === 'string' && parsed.telegramMeta.guideVideoMimeType) {
      GUIDE_VIDEO_MIME_TYPE = parsed.telegramMeta.guideVideoMimeType;
    }
    if (typeof parsed.telegramMeta.guideVideoFileName === 'string') {
      GUIDE_VIDEO_FILE_NAME = parsed.telegramMeta.guideVideoFileName;
    }
    if (typeof parsed.telegramMeta.hasUploadedGuideVideo === 'boolean') {
      HAS_UPLOADED_GUIDE_VIDEO = parsed.telegramMeta.hasUploadedGuideVideo;
    }
  }
  if (Array.isArray(parsed.telegramUserProfiles)) {
    parsed.telegramUserProfiles.forEach((entry: any) => {
      if (Array.isArray(entry) && entry[0] && entry[1] && typeof entry[1] === 'object') {
        telegramUserProfiles.set(String(entry[0]), entry[1]);
      }
    });
  }
}

async function loadStateFromTurso() {
  if (!isTursoConfigured()) return;
  try {
    await ensureTursoSchema();
    const res = await tursoPipeline([
      { sql: 'SELECT key, value_json FROM erp_kv' },
      { sql: 'SELECT image_id FROM sd_photos' },
    ]);
    const kvRows = res[0]?.rows || [];
    const photoRows = res[1]?.rows || [];

    photoRows.forEach((r) => {
      if (r[0]) tursoCachedPhotoIds.add(r[0]);
    });

    if (kvRows.length === 0) {
      // Seed Turso on first run if local state already exists
      await persistStateToTurso();
      return;
    }

    const parsed: Record<string, any> = {};
    for (const row of kvRows) {
      const k = row[0];
      const v = row[1];
      if (!k || !v) continue;
      try {
        parsed[k] = JSON.parse(v);
      } catch {
        // ignore corrupted row
      }
    }
    applySavedSnapshot(parsed);
    seedMissingSdPhotosFromLoadedCatalog();
    console.log(`Turso DB yuklandi: ${products.length} mahsulot, ${orders.length} buyurtma, ${tursoCachedPhotoIds.size} kesh rasm`);
  } catch (err: any) {
    console.warn('Turso DB load warning:', err?.message || err);
  }
}

function loadCatalogCache() {
  try {
    if (!fs.existsSync(CATALOG_CACHE_PATH)) return;
    const raw = fs.readFileSync(CATALOG_CACHE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    applySavedSnapshot(parsed);
  } catch (err) {
    console.warn('Catalog cache load skipped:', err);
  }
}

function saveCatalogCache() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const payload = {
      savedAt: new Date().toISOString(),
      branches,
      categories,
      products,
      priceTypes,
      clients,
      territories,
      orders,
      payments,
      promotions,
      partnerBrands,
      qtyDiscountRules,
      aiConfig,
      systemSettings: {
        minOrderAmountClient: systemSettings.minOrderAmountClient,
        minOrderAmountAgent: systemSettings.minOrderAmountAgent,
        isGeolocationRequiredForClient: systemSettings.isGeolocationRequiredForClient,
        checkoutNoticeEnabled: systemSettings.checkoutNoticeEnabled,
        checkoutNoticeText: systemSettings.checkoutNoticeText,
        companyName: systemSettings.companyName,
        companyInfoText: systemSettings.companyInfoText,
        contactPhone: systemSettings.contactPhone,
      },
      salesDocMeta: {
        baseUrl: salesDocState.baseUrl,
        filialId: salesDocState.filialId,
        filialName: salesDocState.filialName,
        priceTypeId: salesDocState.priceTypeId,
        priceTypeName: salesDocState.priceTypeName,
        warehouseId: salesDocState.warehouseId,
        warehouseName: salesDocState.warehouseName,
        filials: salesDocState.filials,
        lastSyncAt: salesDocState.lastSyncAt,
        lastSyncError: salesDocState.lastSyncError,
        lastPhotoSyncError: salesDocState.lastPhotoSyncError,
        missingPhotoIds: Array.from(knownMissingSdPhotoIds).slice(0, 500),
        lastDiscountSyncAt: salesDocState.lastDiscountSyncAt,
        lastDiscountSyncNote: salesDocState.lastDiscountSyncNote,
        bonuses: salesDocState.bonuses,
        syncedCounts: salesDocState.syncedCounts,
        availablePriceTypes: salesDocState.availablePriceTypes,
        availableWarehouses: salesDocState.availableWarehouses,
      },
      telegramMeta: {
        admins: telegramAdmins,
        customWebAppUrl: CUSTOM_WEB_APP_URL,
        clientQrToken: CLIENT_QR_TOKEN,
        guideVideoUrl: GUIDE_VIDEO_URL,
        guideVideoFileId: GUIDE_VIDEO_FILE_ID,
        guideVideoMimeType: GUIDE_VIDEO_MIME_TYPE,
        guideVideoFileName: GUIDE_VIDEO_FILE_NAME,
        hasUploadedGuideVideo: HAS_UPLOADED_GUIDE_VIDEO,
      },
      telegramUserProfiles: Array.from(telegramUserProfiles.entries()).slice(-1500),
    };
    fs.writeFileSync(CATALOG_CACHE_PATH, JSON.stringify(payload), 'utf8');
  } catch (err) {
    console.warn('Catalog cache write warning:', err);
  }

  if (isTursoConfigured()) {
    queueTursoWrite(persistStateToTurso);
  }
}

interface POSReceipt {
  id: string;
  receiptNumber: string;
  branchId: string;
  cashierName: string;
  items: any[];
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: string;
  cashReceived?: number;
  changeGiven?: number;
  timestamp: string;
}

// Track public origin dynamically
let lastKnownPublicOrigin = '';
app.use((req, _res, next) => {
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    lastKnownPublicOrigin = `${proto}://${host}`.replace('ais-dev-', 'ais-pre-');
  }
  next();
});

// --- MULTI-ADMIN TELEGRAM BOT CONFIGURATION (No hardcoded tokens/IDs) --- //
function parseInitialAdmins(raw?: string): TelegramAdminEntry[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((id) => /^-?\d+$/.test(id))
    .map((chatId, idx) => ({
      chatId,
      name: `Admin ${idx + 1}`,
      active: true,
    }));
}

let TELEGRAM_BOT_TOKEN = process.env.NDGROUP_TELEGRAM_BOT_TOKEN || '';
let telegramAdmins: TelegramAdminEntry[] = parseInitialAdmins(process.env.NDGROUP_TELEGRAM_ADMIN_IDS);
let CUSTOM_WEB_APP_URL = process.env.APP_URL || '';
let CLIENT_QR_TOKEN = crypto.randomBytes(12).toString('hex');
let GUIDE_VIDEO_URL = '';
let GUIDE_VIDEO_FILE_ID = '';
let GUIDE_VIDEO_MIME_TYPE = 'video/mp4';
let GUIDE_VIDEO_FILE_NAME = '';
let HAS_UPLOADED_GUIDE_VIDEO = false;
const telegramUserProfiles = new Map<
  string,
  { phone?: string; name?: string; lat?: number; lng?: number; updatedAt: string }
>();
const pendingAdminVideoSelections = new Map<string, { fileId: string; mimeType: string; fileName: string }>();
let cachedBotInfo: { id?: number; username?: string; first_name?: string } | null = null;
let lastTelegramUpdateId = 0;
let pollingGeneration = 0;
let pollingTimer: ReturnType<typeof setTimeout> | null = null;

function isAuthorizedTelegramAdmin(chatId: string | number | undefined): boolean {
  if (!chatId) return false;
  const normalized = String(chatId).trim();
  return telegramAdmins.some((a) => a.active && a.chatId.trim() === normalized);
}

// --- TELEGRAM WEBAPP INITDATA AUTH & ADMIN MIDDLEWARE --- //
function getActiveAdminSession(req: express.Request): AdminSession | null {
  const authHeader = req.get('authorization') || '';
  let token = '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (typeof req.query.adminToken === 'string') {
    token = req.query.adminToken.trim();
  }
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    adminSessions.delete(token);
    return null;
  }
  return session;
}

function verifyTelegramInitData(rawInitData: string): {
  valid: boolean;
  user?: { id: number; first_name?: string; last_name?: string; username?: string };
  reason?: string;
} {
  if (!rawInitData || typeof rawInitData !== 'string' || rawInitData.trim() === '') {
    return { valid: false, reason: 'TELEGRAM_ONLY' };
  }
  try {
    const params = new URLSearchParams(rawInitData);
    const hash = params.get('hash') || '';
    const userRaw = params.get('user');
    if (!hash || !/^[0-9a-f]{64}$/i.test(hash) || !userRaw) {
      return { valid: false, reason: 'TELEGRAM_AUTH_MALFORMED' };
    }
    const user = JSON.parse(userRaw);
    if (!user || typeof user.id !== 'number' || !Number.isFinite(user.id)) {
      return { valid: false, reason: 'TELEGRAM_USER_MISSING' };
    }

    // Cryptographic HMAC-SHA256 verification when Bot Token is configured
    if (TELEGRAM_BOT_TOKEN) {
      const pairs: string[] = [];
      params.forEach((value, key) => {
        if (key !== 'hash') {
          pairs.push(`${key}=${value}`);
        }
      });
      pairs.sort();
      const dataCheckString = pairs.join('\n');
      const secretKey = crypto.createHmac('sha256', 'WebAppData').update(TELEGRAM_BOT_TOKEN).digest();
      const expectedHex = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

      const hashBuf = Buffer.from(hash, 'hex');
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (hashBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(hashBuf, expectedBuf)) {
        return { valid: false, reason: 'TELEGRAM_HMAC_MISMATCH' };
      }
    }

    return { valid: true, user };
  } catch {
    return { valid: false, reason: 'TELEGRAM_PARSE_ERROR' };
  }
}

function requireAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session = getActiveAdminSession(req);
  if (!session) {
    return res.status(401).json({ error: 'ADMIN_AUTH_REQUIRED', message: 'Admin avtorizatsiyasi talab qilinadi.' });
  }
  (req as any).adminSession = session;
  next();
}

function isValidClientQrToken(candidate: string): boolean {
  if (!candidate || !CLIENT_QR_TOKEN) return false;
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(CLIENT_QR_TOKEN, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireTelegramOrAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session = getActiveAdminSession(req);
  if (session) {
    (req as any).adminSession = session;
    return next();
  }
  const rawInitData = req.get('x-telegram-init-data') || (typeof req.query.initData === 'string' ? req.query.initData : '');
  const verified = verifyTelegramInitData(rawInitData);
  if (verified.valid) {
    (req as any).telegramUser = verified.user;
    return next();
  }

  const qrTokenHeader = req.get('x-client-qr-token') || (typeof req.query.qr === 'string' ? req.query.qr : '');
  if (isValidClientQrToken(qrTokenHeader)) {
    const rawDeviceId = String(req.get('x-client-device-id') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    (req as any).isQrWebClient = true;
    (req as any).qrWebClientId = rawDeviceId || 'qr_guest';
    return next();
  }

  const host = (req.get('x-forwarded-host') || req.get('host') || '').toLowerCase();
  const isDevHost =
    Boolean(host) &&
    !host.startsWith('ais-pre-') &&
    (host.startsWith('ais-dev-') || host.startsWith('localhost') || host.startsWith('127.0.0.1'));
  const hasPreviewSignal =
    req.get('x-ai-studio-preview') === '1' ||
    req.get('x-aistudio-preview') === '1' ||
    req.query.preview === '1';
  const referer = (req.get('referer') || '').toLowerCase();
  const secFetchSite = (req.get('sec-fetch-site') || '').toLowerCase();
  const hasOriginMatch =
    secFetchSite === 'same-origin' ||
    referer.includes('ais-dev-') ||
    referer.includes('localhost') ||
    referer.includes('127.0.0.1');
  if (isDevHost && hasPreviewSignal && hasOriginMatch) {
    (req as any).isAiStudioPreview = true;
    return next();
  }
  return res.status(403).json({
    error: verified.reason || 'TELEGRAM_ONLY',
    message: 'Ushbu mijoz ilovasi Telegram Mini App yoki maxsus QR kod orqali ishlaydi.',
  });
}

// --- PUBLIC ORIGIN HELPERS --- //
function getPublicBaseOrigin(): string {
  if (CUSTOM_WEB_APP_URL && CUSTOM_WEB_APP_URL.startsWith('http')) {
    return CUSTOM_WEB_APP_URL.replace(/\/+$/, '');
  }
  if (process.env.APP_URL && process.env.APP_URL.startsWith('http')) {
    return process.env.APP_URL.replace('ais-dev-', 'ais-pre-').replace(/\/+$/, '');
  }
  if (process.env.RENDER_EXTERNAL_URL && process.env.RENDER_EXTERNAL_URL.startsWith('http')) {
    return process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
  }
  if (lastKnownPublicOrigin && lastKnownPublicOrigin.startsWith('http')) {
    return lastKnownPublicOrigin.replace(/\/+$/, '');
  }
  return '';
}

function getTelegramWebAppUrl(): string {
  const baseUrl = getPublicBaseOrigin();
  if (!baseUrl) return '';
  try {
    const parsed = new URL(baseUrl);
    return parsed.origin + '/';
  } catch {
    return baseUrl;
  }
}

function getAdminPanelUrl(): string {
  const baseUrl = getPublicBaseOrigin();
  if (!baseUrl) return '/admin';
  try {
    const parsed = new URL(baseUrl);
    return `${parsed.origin}/admin`;
  } catch {
    return '/admin';
  }
}

function getClientQrWebAppUrl(fallbackOrigin = ''): string {
  const baseUrl = getPublicBaseOrigin() || fallbackOrigin;
  if (!baseUrl) return `/?qr=${CLIENT_QR_TOKEN}`;
  try {
    const parsed = new URL(baseUrl);
    return `${parsed.origin}/?qr=${CLIENT_QR_TOKEN}`;
  } catch {
    return `/?qr=${CLIENT_QR_TOKEN}`;
  }
}

// --- SALESDOCTOR API V2 STATE & CLIENT (Clever91/salesdoc-api-doc) --- //
interface SalesDocInternalConfig {
  baseUrl: string;
  login: string;
  password: string;
  filialId: string;
  filialName: string;
  priceTypeId: string;
  priceTypeName: string;
  warehouseId: string;
  warehouseName: string;
  userId: string;
  token: string;
  connected: boolean;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  lastPhotoSyncError: string | null;
  lastDiscountSyncAt: string | null;
  lastDiscountSyncNote: string | null;
  workingPhotoStrategy: string | null;
  bonuses: SalesDocBonusItem[];
  syncedCounts: {
    categories: number;
    products: number;
    units: number;
    brands: number;
    warehouses: number;
    clients: number;
    territories: number;
    priceTypes: number;
    discounts: number;
  };
  filials: Array<{ name: string; domain: string; prefix: string; filial_id: string }>;
  availablePriceTypes: Array<{ SD_id: string; CS_id?: string; name: string; type?: string; active?: string }>;
  availableWarehouses: Array<{ SD_id: string; CS_id?: string; name: string; active?: string }>;
}

const salesDocState: SalesDocInternalConfig = {
  baseUrl: process.env.SALESDOC_URL || '',
  login: process.env.SALESDOC_LOGIN || '',
  password: process.env.SALESDOC_PASSWORD || '',
  filialId: process.env.SALESDOC_FILIAL_ID || '',
  filialName: '',
  priceTypeId: '',
  priceTypeName: '',
  warehouseId: '',
  warehouseName: '',
  userId: '',
  token: '',
  connected: false,
  lastSyncAt: null,
  lastSyncError: null,
  lastPhotoSyncError: null,
  lastDiscountSyncAt: null,
  lastDiscountSyncNote: null,
  workingPhotoStrategy: null,
  bonuses: [],
  syncedCounts: {
    categories: 0,
    products: 0,
    units: 0,
    brands: 0,
    warehouses: 0,
    clients: 0,
    territories: 0,
    priceTypes: 0,
    discounts: 0,
  },
  filials: [],
  availablePriceTypes: [],
  availableWarehouses: [],
};

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipVer = net.isIP(hostname.replace(/^\[|\]$/g, ''));
  if (ipVer === 4) {
    const parts = hostname.split('.').map(Number);
    if (
      parts[0] === 127 ||
      parts[0] === 10 ||
      parts[0] === 0 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168)
    ) {
      return true;
    }
  }
  if (ipVer === 6) {
    const clean = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (clean === '::1' || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function validateSalesDocBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('SalesDoctor domen URL manzili kiritilmadi.');
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('SalesDoctor URL manzili noto‘g‘ri formatda.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Faqat HTTPS yoki HTTP protokoli ruxsat etiladi.');
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    throw new Error('Mahalliy yoki ichki tarmoq manzillariga ulanish taqiqlangan.');
  }
  return parsed.origin;
}

function getSafeSalesDocStatus(): SalesDocConfigStatus {
  const photoStats = countSalesDocPhotoStats();
  return {
    configured: Boolean(salesDocState.baseUrl && salesDocState.login && salesDocState.password),
    connected: salesDocState.connected,
    baseUrl: salesDocState.baseUrl,
    login: salesDocState.login,
    hasPassword: Boolean(salesDocState.password),
    filialId: salesDocState.filialId,
    filialName: salesDocState.filialName,
    priceTypeId: salesDocState.priceTypeId,
    priceTypeName: salesDocState.priceTypeName,
    warehouseId: salesDocState.warehouseId,
    warehouseName: salesDocState.warehouseName,
    lastSyncAt: salesDocState.lastSyncAt,
    lastSyncError: salesDocState.lastSyncError,
    cachedPhotosCount: photoStats.cachedPhotosCount,
    totalPhotoProductsCount: photoStats.totalPhotoProductsCount,
    lastPhotoSyncError: salesDocState.lastPhotoSyncError,
    lastDiscountSyncAt: salesDocState.lastDiscountSyncAt,
    lastDiscountSyncNote: salesDocState.lastDiscountSyncNote,
    syncedCounts: { ...salesDocState.syncedCounts },
    bonuses: (salesDocState.bonuses || []).map((b) => {
      const linked = qtyDiscountRules.find(
        (r) => r.salesDocId && r.salesDocId === b.sdId && (r.source === 'manual' || getQtyRuleType(r) !== 'info')
      );
      return { ...b, linkedRuleId: linked?.id };
    }),
    filials: [...salesDocState.filials],
    availablePriceTypes: [...salesDocState.availablePriceTypes],
    availableWarehouses: [...salesDocState.availableWarehouses],
  };
}

function formatSalesDocErrorMessage(raw: any, fallback: string): string {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') return raw.trim() || fallback;
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  if (Array.isArray(raw)) {
    const parts = raw.map((item) => formatSalesDocErrorMessage(item, '')).filter(Boolean);
    return parts.join('; ') || fallback;
  }
  if (typeof raw === 'object') {
    const direct =
      raw.message ??
      raw.error ??
      raw.text ??
      raw.description ??
      raw.detail ??
      raw.msg ??
      raw.reason;
    if (direct !== undefined && direct !== raw) {
      const extracted = formatSalesDocErrorMessage(direct, '');
      if (extracted) {
        return raw.code !== undefined ? `[${raw.code}] ${extracted}` : extracted;
      }
    }
    try {
      const serialized = JSON.stringify(raw);
      if (serialized && serialized !== '{}') return serialized;
    } catch {
      // fall through
    }
  }
  return fallback;
}

async function salesDocLogin(baseUrl: string, login: string, password: string): Promise<{ userId: string; token: string }> {
  const endpoint = `${baseUrl}/api/v2`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      method: 'login',
      auth: { login, password },
    }),
  });

  if (!res.ok) {
    throw new Error(`SalesDoctor login HTTP ${res.status}`);
  }

  const json: any = await res.json();
  if (!json?.status || !json?.result?.token) {
    throw new Error(
      formatSalesDocErrorMessage(json?.error ?? json?.message, 'SalesDoctor login yoki parol noto‘g‘ri.')
    );
  }

  return {
    userId: String(json.result.userId || json.result.user_id || ''),
    token: String(json.result.token),
  };
}

let activeSalesDocLoginPromise: Promise<{ userId: string; token: string }> | null = null;
let activeFullSalesDocSyncPromise: Promise<SalesDocConfigStatus> | null = null;

async function ensureSalesDocAuth(staleToken?: string): Promise<{ userId: string; token: string }> {
  if (!salesDocState.baseUrl || !salesDocState.login || !salesDocState.password) {
    throw new Error('SalesDoctor ulanish ma‘lumotlari kiritilmagan.');
  }
  // Reuse token if another concurrent call already refreshed it past `staleToken`
  if (salesDocState.token && (!staleToken || salesDocState.token !== staleToken)) {
    return { userId: salesDocState.userId, token: salesDocState.token };
  }
  // Coalesce concurrent logins because SalesDoctor invalidates the previous token on each login
  if (activeSalesDocLoginPromise) {
    const existing = await activeSalesDocLoginPromise;
    if (!staleToken || existing.token !== staleToken) {
      return existing;
    }
  }
  if (staleToken && salesDocState.token === staleToken) {
    salesDocState.token = '';
  }
  const baseUrl = salesDocState.baseUrl;
  const login = salesDocState.login;
  const password = salesDocState.password;
  const p = salesDocLogin(baseUrl, login, password)
    .then((authRes) => {
      if (salesDocState.baseUrl === baseUrl && salesDocState.login === login && salesDocState.password === password) {
        salesDocState.userId = authRes.userId;
        salesDocState.token = authRes.token;
        salesDocState.connected = true;
      }
      return authRes;
    })
    .finally(() => {
      if (activeSalesDocLoginPromise === p) {
        activeSalesDocLoginPromise = null;
      }
    });
  activeSalesDocLoginPromise = p;
  return p;
}

async function salesDocCall(
  method: string,
  params?: Record<string, any>,
  data?: Record<string, any>,
  retryOnAuth: boolean | number = 2
): Promise<any> {
  if (!salesDocState.baseUrl || !salesDocState.login || !salesDocState.password) {
    throw new Error('SalesDoctor ulanish ma‘lumotlari kiritilmagan.');
  }

  const retriesLeft = typeof retryOnAuth === 'boolean' ? (retryOnAuth ? 1 : 0) : Math.max(0, retryOnAuth);
  const { userId: usedUserId, token: usedToken } = await ensureSalesDocAuth();

  const payload: Record<string, any> = {
    method,
    auth: {
      userId: usedUserId,
      token: usedToken,
    },
  };

  if (salesDocState.filialId && salesDocState.filialId !== '0') {
    payload.filial = { filial_id: salesDocState.filialId };
  }
  if (params) payload.params = params;
  if (data) payload.data = data;

  const res = await fetch(`${salesDocState.baseUrl}/api/v2`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify(payload),
  });

  if (res.status === 401 && retriesLeft > 0) {
    await new Promise((r) => setTimeout(r, 250));
    await ensureSalesDocAuth(usedToken);
    return salesDocCall(method, params, data, retriesLeft - 1);
  }

  if (!res.ok) {
    throw new Error(`SalesDoctor ${method} HTTP ${res.status}`);
  }

  const json: any = await res.json();
  if (json?.status === false) {
    const errMsg = formatSalesDocErrorMessage(
      json?.error ?? json?.message,
      `SalesDoctor ${method} xatosi`
    );
    if (retriesLeft > 0 && /token|auth|login|unauthoriz|\b401\b/i.test(errMsg)) {
      await new Promise((r) => setTimeout(r, 250));
      await ensureSalesDocAuth(usedToken);
      return salesDocCall(method, params, data, retriesLeft - 1);
    }
    throw new Error(errMsg);
  }

  return json;
}

async function salesDocPaginatedFetch(
  method: string,
  resultKey: string,
  extraParams?: Record<string, any>
): Promise<any[]> {
  const limit = 500;
  let page = 1;
  const collected: any[] = [];

  while (page <= 50) {
    const json = await salesDocCall(method, {
      ...(extraParams || {}),
      limit,
      page,
    });

    const resultObj = json?.result;
    let items: any[] = [];
    if (Array.isArray(resultObj)) {
      items = resultObj;
    } else if (resultObj && Array.isArray(resultObj[resultKey])) {
      items = resultObj[resultKey];
    } else if (resultObj && typeof resultObj === 'object') {
      const firstArr = Object.values(resultObj).find((v) => Array.isArray(v));
      if (Array.isArray(firstArr)) items = firstArr;
    }

    collected.push(...items);

    const total = Number(json?.pagination?.total || 0);
    if (items.length === 0 || (total > 0 && collected.length >= total) || items.length < limit) {
      break;
    }
    page += 1;
  }

  return collected;
}

function mapSalesDocUnit(shortName?: string, fullName?: string): Product['unit'] {
  const raw = `${shortName || ''} ${fullName || ''}`.trim().toLowerCase();
  if (raw.includes('кг') || raw === 'kg') return 'kg';
  if (raw.includes('л') || raw.includes('litr') || raw === 'l') return 'litr';
  if (raw.includes('кор') || raw.includes('бл') || raw.includes('quti') || raw.includes('upak')) return 'quti';
  if (raw.includes('пач') || raw.includes('pach')) return 'pachka';
  if (raw.includes('шт') || raw.includes('dona') || raw.includes('pcs')) return 'dona';
  return shortName?.trim() || 'dona';
}

function extractSalesDocProductImageMeta(sdProd: any): {
  imageID: string;
  imageUrl: string;
  dataUrl: string;
} {
  const firstArrayImg = Array.isArray(sdProd?.images) && sdProd.images.length > 0 ? sdProd.images[0] : null;
  const candidateId =
    sdProd?.imageID ??
    sdProd?.image_id ??
    sdProd?.photoID ??
    sdProd?.photo_id ??
    (typeof firstArrayImg === 'object' ? firstArrayImg?.imageID || firstArrayImg?.id : undefined);

  const rawId = candidateId !== undefined && candidateId !== null ? String(candidateId).trim() : '';
  const imageID = rawId && rawId !== '0' && rawId.toLowerCase() !== 'null' && isValidSalesDocImageId(rawId) ? rawId : '';

  const rawUrlCandidates = [
    sdProd?.imageUrl,
    sdProd?.image_url,
    sdProd?.thumbUrl,
    sdProd?.thumb_url,
    sdProd?.photoUrl,
    sdProd?.photo_url,
    sdProd?.img,
    sdProd?.photo,
    sdProd?.image,
    sdProd?.thumb,
    typeof firstArrayImg === 'string' ? firstArrayImg : firstArrayImg?.url || firstArrayImg?.imageUrl || firstArrayImg?.path,
  ];

  let imageUrl = '';
  let dataUrl = '';
  for (const val of rawUrlCandidates) {
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    if (!trimmed || trimmed === '0' || trimmed.toLowerCase() === 'null') continue;
    if (trimmed.startsWith('data:image/')) {
      dataUrl = trimmed;
      break;
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
      imageUrl = trimmed;
      break;
    }
    if (isValidSalesDocImageId(trimmed) && !imageID) {
      return { imageID: trimmed, imageUrl: '', dataUrl: '' };
    }
  }

  return { imageID, imageUrl, dataUrl };
}

function buildSalesDocProductImageUrl(sdProd: any): string {
  const meta = extractSalesDocProductImageMeta(sdProd);
  if (meta.dataUrl) {
    const cleanBase64 = meta.dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buf = Buffer.from(cleanBase64, 'base64');
    const mime = detectImageMimeType(buf);
    if (mime) {
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'jpg';
      const fallbackFileId = meta.imageID || `sd_${String(sdProd?.SD_id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '')}.${ext}`;
      if (writeCachedSdPhoto(fallbackFileId, buf)) {
        return `/api/salesdoc/photo?imageID=${encodeURIComponent(fallbackFileId)}`;
      }
    }
  }
  if (meta.imageID) {
    return `/api/salesdoc/photo?imageID=${encodeURIComponent(meta.imageID)}`;
  }
  if (meta.imageUrl) {
    let resolved = meta.imageUrl;
    if (resolved.startsWith('/') && salesDocState.baseUrl) {
      resolved = `${salesDocState.baseUrl}${resolved}`;
    }
    if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
      return `/api/salesdoc/photo?imageUrl=${encodeURIComponent(resolved)}`;
    }
  }
  return '';
}

async function tryFetchSafeImageUrl(rawUrl: string, useToken = false): Promise<{ buffer: Buffer; mimeType: string } | null> {
  try {
    let normalizedUrl = rawUrl.trim();
    if (normalizedUrl.startsWith('/') && salesDocState.baseUrl) {
      normalizedUrl = `${salesDocState.baseUrl}${normalizedUrl}`;
    }
    if (!normalizedUrl.startsWith('http://') && !normalizedUrl.startsWith('https://')) {
      return null;
    }
    const parsed = new URL(normalizedUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isPrivateOrBlockedHost(parsed.hostname)) return null;

    const headers: Record<string, string> = {};
    if (useToken && salesDocState.token) {
      headers['Authorization'] = `Bearer ${salesDocState.token}`;
    }
    const res = await fetch(parsed.toString(), {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    const buf = Buffer.from(arr);
    const mimeType = detectImageMimeType(buf);
    if (!mimeType) return null;
    return { buffer: buf, mimeType };
  } catch {
    return null;
  }
}

async function extractPhotoFromJsonResponse(json: any): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!json) return null;
  if (json?.status === false) return null;

  const result = json?.result ?? json;
  const candidateObj = Array.isArray(result) ? result[0] : result;

  if (typeof candidateObj === 'string') {
    const str = candidateObj.trim();
    if (str.startsWith('http://') || str.startsWith('https://') || str.startsWith('/')) {
      return tryFetchSafeImageUrl(str, true);
    }
    if (str.length > 48) {
      const cleanBase64 = str.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const buf = Buffer.from(cleanBase64, 'base64');
      const mimeType = detectImageMimeType(buf);
      if (mimeType) return { buffer: buf, mimeType };
    }
    return null;
  }

  if (candidateObj && typeof candidateObj === 'object') {
    const base64Fields = [
      candidateObj.image,
      candidateObj.base64,
      candidateObj.data,
      candidateObj.photo,
      candidateObj.file,
      candidateObj.content,
    ];
    for (const val of base64Fields) {
      if (typeof val === 'string' && val.length > 48 && !val.startsWith('http')) {
        const cleanBase64 = val.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        const buf = Buffer.from(cleanBase64, 'base64');
        const mimeType = detectImageMimeType(buf);
        if (mimeType) return { buffer: buf, mimeType };
      }
    }
    const urlFields = [
      candidateObj.imageUrl,
      candidateObj.image_url,
      candidateObj.url,
      candidateObj.src,
      candidateObj.path,
      candidateObj.link,
      candidateObj.photoUrl,
      candidateObj.photo_url,
    ];
    for (const u of urlFields) {
      if (typeof u === 'string' && u.trim()) {
        const fetched = await tryFetchSafeImageUrl(u, true);
        if (fetched) return fetched;
      }
    }
  }
  return null;
}

async function ensureSalesDocSessionToken(staleToken?: string): Promise<boolean> {
  if (!salesDocState.baseUrl || !salesDocState.login || !salesDocState.password) return false;
  try {
    await ensureSalesDocAuth(staleToken);
    return true;
  } catch {
    return false;
  }
}

async function trySalesDocRpcPhoto(
  method: string,
  params: Record<string, any>
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!salesDocState.baseUrl || !salesDocState.login || !salesDocState.password) return null;
  const hasAuth = await ensureSalesDocSessionToken();
  if (!hasAuth) return null;

  const execCall = async () => {
    const usedToken = salesDocState.token;
    const photoPayload: Record<string, any> = {
      method,
      auth: { userId: salesDocState.userId, token: usedToken },
      params,
    };
    if (salesDocState.filialId && salesDocState.filialId !== '0') {
      photoPayload.filial = { filial_id: salesDocState.filialId };
    }
    const res = await fetch(`${salesDocState.baseUrl}/api/v2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(photoPayload),
    });
    return { res, usedToken };
  };

  let { res, usedToken } = await execCall();
  if (res.status === 401) {
    if (await ensureSalesDocSessionToken(usedToken)) {
      ({ res, usedToken } = await execCall());
    }
  }
  if (!res.ok) return null;

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json') || ct.includes('text/')) {
    const text = await res.text().catch(() => '');
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      return null;
    }
    if (
      json?.status === false &&
      /token|auth|login|unauthoriz/i.test(formatSalesDocErrorMessage(json?.error ?? json?.message, ''))
    ) {
      if (await ensureSalesDocSessionToken(usedToken)) {
        ({ res, usedToken } = await execCall());
        if (!res.ok) return null;
        json = await res.json().catch(() => null);
      }
    }
    return extractPhotoFromJsonResponse(json);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  const mimeType = detectImageMimeType(buf);
  return mimeType ? { buffer: buf, mimeType } : null;
}

function getSalesDocStaticPathCandidates(imageID: string): Array<{ key: string; url: string }> {
  const base = salesDocState.baseUrl;
  if (!base) return [];
  const enc = encodeURIComponent(imageID);
  const paths = [
    '/images/product/',
    '/images/products/',
    '/upload/product/',
    '/upload/products/',
    '/uploads/product/',
    '/uploads/products/',
    '/uploads/',
    '/images/',
    '/img/product/',
    '/img/products/',
    '/media/product/',
    '/media/products/',
    '/files/product/',
    '/files/products/',
    '/storage/products/',
    '/storage/product/',
    '/photo/',
    '/photos/',
  ];
  const out = paths.map((p) => ({
    key: `static:${p}`,
    url: `${base}${p}${enc}`,
  }));

  // Also include valid non-private filial domains if provided by SalesDoctor
  for (const f of salesDocState.filials) {
    if (!f.domain) continue;
    try {
      const fOrigin = validateSalesDocBaseUrl(f.domain);
      if (fOrigin && fOrigin !== base) {
        out.push(
          { key: `filial:${fOrigin}:/images/product/`, url: `${fOrigin}/images/product/${enc}` },
          { key: `filial:${fOrigin}:/uploads/product/`, url: `${fOrigin}/uploads/product/${enc}` },
          { key: `filial:${fOrigin}:/images/products/`, url: `${fOrigin}/images/products/${enc}` }
        );
      }
    } catch {
      // ignore invalid domain
    }
  }
  return out;
}

async function fetchAndCacheSalesDocPhoto(opts: {
  imageID?: string;
  imageUrl?: string;
  sdProductId?: string;
  bypassNegativeCache?: boolean;
}): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const imageID = opts.imageID?.trim() || '';
  const imageUrl = opts.imageUrl?.trim() || '';
  const cacheKey = imageID || (imageUrl ? getUrlPhotoCacheKey(imageUrl) : '');

  if (cacheKey) {
    const cached =
      readCachedSdPhoto(cacheKey) ||
      (tursoCachedPhotoIds.has(cacheKey) ? await readSdPhotoFromTurso(cacheKey) : null);
    if (cached) {
      knownMissingSdPhotoIds.delete(cacheKey);
      missingSdPhotoCache.delete(cacheKey);
      return cached;
    }
    if (!opts.bypassNegativeCache && isSdPhotoMarkedMissing(cacheKey)) {
      return null;
    }
    const existingInflight = inflightSdPhotoFetches.get(cacheKey);
    if (existingInflight) {
      return existingInflight;
    }
  }

  const work = (async (): Promise<{ buffer: Buffer; mimeType: string } | null> => {
    // 1. Direct URL if provided
    if (imageUrl) {
      const fetched = (await tryFetchSafeImageUrl(imageUrl, false)) || (await tryFetchSafeImageUrl(imageUrl, true));
      if (fetched) {
        const writeKey = imageID || getUrlPhotoCacheKey(imageUrl);
        writeCachedSdPhoto(writeKey, fetched.buffer);
        return fetched;
      }
    }

    if (!imageID || !isValidSalesDocImageId(imageID) || !salesDocState.baseUrl) {
      if (cacheKey) markSdPhotoMissing(cacheKey);
      return null;
    }

    const staticCandidates = getSalesDocStaticPathCandidates(imageID);
    const rpcCandidates: Array<{ key: string; method: string; params: Record<string, any> }> = [
      { key: 'rpc:getPhoto:imageID', method: 'getPhoto', params: { imageID } },
      { key: 'rpc:getPhoto:image_id', method: 'getPhoto', params: { image_id: imageID } },
      { key: 'rpc:getPhoto:id', method: 'getPhoto', params: { id: imageID } },
      { key: 'rpc:getPhoto:photo', method: 'getPhoto', params: { photo: imageID } },
      { key: 'rpc:getProductPhoto:imageID', method: 'getProductPhoto', params: { imageID } },
      { key: 'rpc:getImage:imageID', method: 'getImage', params: { imageID } },
    ];
    if (opts.sdProductId) {
      rpcCandidates.push({
        key: 'rpc:getPhoto:product',
        method: 'getPhoto',
        params: { product: { SD_id: opts.sdProductId }, imageID },
      });
    }

    // Try remembered working strategy first for maximum speed across 100+ products
    if (salesDocState.workingPhotoStrategy) {
      const rememberedStatic = staticCandidates.find((c) => c.key === salesDocState.workingPhotoStrategy);
      if (rememberedStatic) {
        const res =
          (await tryFetchSafeImageUrl(rememberedStatic.url, false)) ||
          (await tryFetchSafeImageUrl(rememberedStatic.url, true));
        if (res) {
          writeCachedSdPhoto(imageID, res.buffer);
          return res;
        }
      }
      const rememberedRpc = rpcCandidates.find((c) => c.key === salesDocState.workingPhotoStrategy);
      if (rememberedRpc) {
        const res = await trySalesDocRpcPhoto(rememberedRpc.method, rememberedRpc.params);
        if (res) {
          writeCachedSdPhoto(imageID, res.buffer);
          return res;
        }
      }
    }

    // Probe static paths first (fast HTTP GETs)
    for (const candidate of staticCandidates) {
      const res =
        (await tryFetchSafeImageUrl(candidate.url, false)) ||
        (await tryFetchSafeImageUrl(candidate.url, true));
      if (res) {
        salesDocState.workingPhotoStrategy = candidate.key;
        writeCachedSdPhoto(imageID, res.buffer);
        return res;
      }
    }

    // Probe SalesDoctor RPC photo methods
    if (salesDocState.login && salesDocState.password) {
      for (const rpc of rpcCandidates) {
        const res = await trySalesDocRpcPhoto(rpc.method, rpc.params);
        if (res) {
          salesDocState.workingPhotoStrategy = rpc.key;
          writeCachedSdPhoto(imageID, res.buffer);
          return res;
        }
      }
    }

    markSdPhotoMissing(imageID);
    return null;
  })();

  if (!cacheKey) return work;
  inflightSdPhotoFetches.set(cacheKey, work);
  try {
    return await work;
  } finally {
    if (inflightSdPhotoFetches.get(cacheKey) === work) {
      inflightSdPhotoFetches.delete(cacheKey);
    }
  }
}

let isPrefetchingSdPhotos = false;
async function prefetchSalesDocPhotos(
  targetProducts: Product[] = products,
  options?: { forceRetryMissing?: boolean }
): Promise<{
  totalWithImages: number;
  cached: number;
  newlyDownloaded: number;
  failed: number;
}> {
  const candidates = targetProducts
    .map((p) => ({
      product: p,
      imageID: extractImageIdFromProduct(p),
    }))
    .filter((item) => item.imageID !== '');

  if (candidates.length === 0) {
    salesDocState.lastPhotoSyncError = null;
    return { totalWithImages: 0, cached: 0, newlyDownloaded: 0, failed: 0 };
  }

  if (isPrefetchingSdPhotos) {
    const stats = countSalesDocPhotoStats();
    return {
      totalWithImages: candidates.length,
      cached: stats.cachedPhotosCount,
      newlyDownloaded: 0,
      failed: Math.max(0, candidates.length - stats.cachedPhotosCount),
    };
  }

  isPrefetchingSdPhotos = true;
  if (options?.forceRetryMissing) {
    knownMissingSdPhotoIds.clear();
    missingSdPhotoCache.clear();
  }
  let newlyDownloaded = 0;
  let alreadyCached = 0;
  let failed = 0;

  try {
    // First probe uncached images (skip any already saved on disk OR in Turso sd_photos)
    const uncached: typeof candidates = [];
    for (const item of candidates) {
      if (isSdPhotoLocallyOrTursoCached(item.imageID)) {
        knownMissingSdPhotoIds.delete(item.imageID);
        missingSdPhotoCache.delete(item.imageID);
        alreadyCached += 1;
      } else {
        uncached.push(item);
      }
    }

    if (uncached.length > 0) {
      const first = uncached.shift()!;
      const firstResult = await fetchAndCacheSalesDocPhoto({
        imageID: first.imageID,
        sdProductId: first.product.salesDocId,
        bypassNegativeCache: Boolean(options?.forceRetryMissing),
      });
      if (firstResult) newlyDownloaded += 1;
      else failed += 1;

      // Batch remaining downloads with bounded concurrency (5 workers)
      const concurrency = 5;
      let idx = 0;
      const workers = Array.from({ length: Math.min(concurrency, uncached.length) }, async () => {
        while (idx < uncached.length) {
          const current = uncached[idx++];
          const res = await fetchAndCacheSalesDocPhoto({
            imageID: current.imageID,
            sdProductId: current.product.salesDocId,
            bypassNegativeCache: Boolean(options?.forceRetryMissing),
          });
          if (res) newlyDownloaded += 1;
          else failed += 1;
        }
      });
      await Promise.all(workers);
    }

    const totalCached = alreadyCached + newlyDownloaded;
    if (candidates.length > 0 && totalCached === 0) {
      salesDocState.lastPhotoSyncError =
        "SalesDoctor serveridan mahsulot rasmlarini yuklab bo'lmadi (getPhoto va statik rasm yo'llari rasm qaytarmadi).";
    } else if (failed > 0 && totalCached > 0) {
      salesDocState.lastPhotoSyncError = `${totalCached}/${candidates.length} rasm saqlandi, ${failed} ta rasm topilmadi.`;
    } else {
      salesDocState.lastPhotoSyncError = null;
    }

    return {
      totalWithImages: candidates.length,
      cached: totalCached,
      newlyDownloaded,
      failed,
    };
  } finally {
    isPrefetchingSdPhotos = false;
  }
}

function normalizeSalesDocDate(val: any): string | undefined {
  if (!val) return undefined;
  const s = String(val).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (!m) return undefined;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return date;
  const time = `${m[4]}:${m[5]}:${m[6] || '00'}`;
  const zone = m[7]
    ? m[7] === 'Z'
      ? 'Z'
      : m[7].includes(':')
        ? m[7]
        : `${m[7].slice(0, 3)}:${m[7].slice(3)}`
    : '+05:00';
  return `${date}T${time}${zone}`;
  
}

function normalizeUnitFromText(raw?: string): string {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'dona';
  if (/^(кг|kg)/.test(s)) return 'kg';
  if (/^(кор|kor|quti|box|блок|blok|upak|упак)/.test(s)) return 'korobka';
  if (/^(қоп|qop|меш|mesh)/.test(s)) return 'qop';
  if (/^(пач|pach)/.test(s)) return 'pachka';
  if (/^(л|litr|l\b)/.test(s)) return 'litr';
  return 'dona';
}

const CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

function translitRuUz(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[ʻ’'`]/g, '')
    .replace(/[а-яёўқғҳ]/g, (ch) => CYR_TO_LAT[ch] ?? ch);
}

const PROMO_STOP_WORDS = new Set([
  'aksiya', 'aktsiya', 'bonus', 'skidka', 'skitka', 'chegirma', 'sovga',
  'dan', 'va', 'uchun', 'bilan', 'sht', 'dona', 'ot', 'do', 'na', 'po',
]);

function normalizeWeightUnits(text: string): string {
  return text
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:gr|gramm|gram|g)(?![a-z0-9])/g, (_, n) => `${n.replace(',', '.')}g`)
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilogramm?)(?![a-z0-9])/g, (_, n) => `${n.replace(',', '.')}kg`)
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:ml|millilitr)(?![a-z0-9])/g, (_, n) => `${n.replace(',', '.')}ml`)
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:litr|ltr|l)(?![a-z0-9])/g, (_, n) => `${n.replace(',', '.')}l`);
}

function tokenizePromoText(input: string, stripPromoExpr = false): string[] {
  let s = translitRuUz(input);
  if (stripPromoExpr) {
    s = s
      .replace(/\b\d{1,3}\s*\+\s*\d{1,2}\b/g, ' ')
      .replace(/[-−]?\s*\d{1,2}(?:[.,]\d{1,2})?\s*%/g, ' ')
      .replace(/\(.*?\)/g, ' ');
  }
  s = normalizeWeightUnits(s);
  const raw = s.match(/[a-z0-9]+(?:\.[0-9]+)?/g) || [];
  return Array.from(
    new Set(
      raw.filter((t) => t.length >= 2 && !PROMO_STOP_WORDS.has(t))
    )
  );
}

function inferSalesDocRuleScope(
  name: string,
  cats: Category[],
  brandNames: string[],
  prods: Product[]
): { scope: QtyDiscountRule['scope']; targetIds: string[] } {
  const tokens = tokenizePromoText(name, true);
  const hasAnchorWord = tokens.some((t) => /[a-z]/.test(t) && t.length >= 4);

  // 1. Product-level match when the bonus title contains specific word/weight tokens (e.g. "мачос 90гр")
  if (hasAnchorWord && tokens.length >= 1 && prods.length > 0) {
    const matchedProds = prods.filter((p) => {
      if (p.isHidden) return false;
      const pTokens = new Set(tokenizePromoText(`${p.nameUz || ''} ${p.nameRu || ''} ${p.brand || ''}`));
      return tokens.every((tok) => {
        if (pTokens.has(tok)) return true;
        // Allow prefix match for long Latin/Cyrillic stems (e.g. semichka/semichki)
        if (/^[a-z]{5,}$/.test(tok)) {
          for (const pt of pTokens) {
            if (pt.startsWith(tok.slice(0, 5)) && Math.abs(pt.length - tok.length) <= 3) return true;
          }
        }
        return false;
      });
    });
    if (matchedProds.length >= 1 && matchedProds.length <= 40) {
      return { scope: 'product', targetIds: matchedProds.map((p) => p.id) };
    }
  }

  // 2. Category or brand match using transliterated Cyrillic<->Latin comparison
  const normName = translitRuUz(name);
  const matchedCat = cats
    .filter((c) => !c.isHidden && c.nameUz.trim().length >= 4)
    .find((c) => {
      const cleanCat = translitRuUz(c.nameUz.replace(/\(.*?\)/g, '').trim());
      if (cleanCat.length < 4) return false;
      if (normName.includes(cleanCat)) return true;
      const catWords = tokenizePromoText(cleanCat).filter((w) => /^[a-z]{4,}$/.test(w));
      return catWords.length > 0 && catWords.every((cw) => tokens.some((t) => t === cw || (cw.length >= 5 && t.startsWith(cw.slice(0, 5)))));
    });
  if (matchedCat) {
    return { scope: 'category', targetIds: [matchedCat.id] };
  }

  const matchedBrand = brandNames
    .filter((b) => b.trim().length >= 4)
    .find((b) => {
      const cleanBrand = translitRuUz(b.trim());
      return cleanBrand.length >= 4 && normName.includes(cleanBrand);
    });
  if (matchedBrand) {
    return { scope: 'brand', targetIds: [matchedBrand.trim()] };
  }

  return { scope: 'all', targetIds: [] };
}

function deriveDiscountBadge(
  title: string,
  scope: QtyDiscountRule['scope'],
  targetIds: string[],
  cats: Category[],
  prods: Product[] = [],
  discountType?: QtyDiscountType
): string {
  if (scope === 'category' && targetIds.length === 1) {
    const c = cats.find((x) => x.id === targetIds[0]);
    if (c?.nameUz) return c.nameUz.replace(/\(.*?\)/g, '').trim().toUpperCase().slice(0, 14);
  }
  if (scope === 'brand' && targetIds.length === 1) {
    return targetIds[0].trim().toUpperCase().slice(0, 14);
  }
  if (scope === 'product' && targetIds.length > 0 && prods.length > 0) {
    const idSet = new Set(targetIds);
    const catIds = Array.from(new Set(prods.filter((p) => idSet.has(p.id) && p.categoryId).map((p) => p.categoryId)));
    if (catIds.length === 1) {
      const c = cats.find((x) => x.id === catIds[0]);
      if (c?.nameUz) return c.nameUz.replace(/\(.*?\)/g, '').trim().toUpperCase().slice(0, 14);
    }
  }
  if (scope === 'all' && discountType !== 'info') return 'BARCHASI';
  const cleaned = title.replace(/[-−+]?\d+[\d\s.,]*%?/g, '').replace(/\(.*?\)/g, '').trim();
  const firstWord = cleaned.split(/\s+/).find((w) => w.length >= 3) || 'AKSIYA';
  return firstWord.toUpperCase().slice(0, 14);
}

function refineAutoSyncedDiscountScopes() {
  if (!Array.isArray(qtyDiscountRules) || qtyDiscountRules.length === 0) return;
  const brandNames = Array.from(new Set(products.map((p) => String(p.brand || '').trim()).filter(Boolean)));
  let changed = false;
  qtyDiscountRules = qtyDiscountRules.map((r) => {
    if (r.source !== 'salesdoc') return r;
    const isInfo = getQtyRuleType(r) === 'info';
    let next = r;
    if (r.scope === 'all' && (!Array.isArray(r.targetIds) || r.targetIds.length === 0)) {
      const inferred = inferSalesDocRuleScope(r.title, categories, brandNames, products);
      if (inferred.scope === 'product' && inferred.targetIds.length > 0) {
        const nextBadge =
          !r.badgeLabel || r.badgeLabel.toUpperCase() === 'BARCHASI'
            ? deriveDiscountBadge(r.title, inferred.scope, inferred.targetIds, categories, products, r.discountType)
            : r.badgeLabel;
        next = { ...r, scope: inferred.scope, targetIds: inferred.targetIds, badgeLabel: nextBadge };
        changed = true;
      }
    }
    if (isInfo && (!next.badgeLabel || next.badgeLabel.toUpperCase() === 'BARCHASI')) {
      const nextBadge = deriveDiscountBadge(next.title, next.scope, next.targetIds || [], categories, products, 'info');
      if (nextBadge !== next.badgeLabel) {
        next = { ...next, badgeLabel: nextBadge };
        changed = true;
      }
    }
    return next;
  }).filter((r) => r.source !== 'salesdoc' || (r.scope === 'product' && Array.isArray(r.targetIds) && r.targetIds.length > 0));
  if (changed) {
    console.info('Refined auto-synced SalesDoctor discount scopes using product/category transliteration.');
  }
}

function extractSalesDocArray(json: any, preferredKeys: string[]): any[] {
  const r = json?.result;
  if (Array.isArray(r)) return r;
  if (r && typeof r === 'object') {
    for (const k of preferredKeys) {
      if (Array.isArray(r[k])) return r[k];
    }
    const first = Object.values(r).find((v) => Array.isArray(v));
    if (Array.isArray(first)) return first;
  }
  return [];
}

function mapSalesDocRecordToRule(
  rec: any,
  prefix: string,
  cats: Category[],
  brandNames: string[],
  prods: Product[] = []
): QtyDiscountRule | null {
  if (!rec || typeof rec !== 'object') return null;
  const sdId = String(rec.SD_id ?? rec.id ?? rec.CS_id ?? '').trim();
  if (!sdId) return null;
  const isActive = rec.active !== 'N' && rec.active !== false && rec.active !== 0 && rec.status !== 'inactive';
  const nestedTerms = rec.conditions ?? rec.condition ?? rec.rule ?? rec.parameters ?? rec.discountRule ?? null;
  if (nestedTerms && typeof nestedTerms === 'object' && !Array.isArray(nestedTerms)) {
    rec = { ...nestedTerms, ...rec };
  }
  const rawName = String(rec.name ?? rec.title ?? rec.description ?? '').trim();
  if (!rawName) return null;
  const name = rawName.slice(0, 100);
  const fullSdId = `${prefix}:${sdId}`;

  const startDate = normalizeSalesDocDate(rec.startDate ?? rec.dateFrom ?? rec.date_from ?? rec.start_date ?? rec.validFrom ?? rec.valid_from ?? rec.dateStart ?? rec.date_start ?? rec.from);
  const endDate = normalizeSalesDocDate(rec.endDate ?? rec.dateTo ?? rec.date_to ?? rec.end_date ?? rec.validTo ?? rec.valid_to ?? rec.dateEnd ?? rec.date_end ?? rec.to);

  // Extract structured targets if present on SalesDoctor tenant payload
  const readIds = (arr: any, mapFn: (x: any) => string) =>
    (Array.isArray(arr) ? arr : arr ? [arr] : []).map(mapFn).filter(Boolean).slice(0, 200);
  const catIds = readIds(rec.categories ?? rec.category ?? rec.productCategories, (x) => {
    const id = typeof x === 'object' ? String(x.SD_id ?? x.id ?? '').trim() : String(x).trim();
    return id ? (id.startsWith('sd_cat_') ? id : `sd_cat_${id}`) : '';
  });
  const prodIds = readIds(rec.products ?? rec.product ?? rec.bonusProducts ?? rec.product_ids ?? rec.productIds ?? rec.items ?? rec.goods ?? rec.targets ?? rec.conditions?.products ?? rec.conditions?.items ?? rec.condition?.products ?? rec.rule?.products, (x) => {
    const id = typeof x === 'object' ? String(x.SD_id ?? x.product_id ?? x.productId ?? x.goods_id ?? x.goodsId ?? x.id ?? '').trim() : String(x).trim();
    return id ? (id.startsWith('sd_prod_') ? id : `sd_prod_${id}`) : '';
  });
  const brIds = readIds(rec.brands ?? rec.brand, (x) =>
    typeof x === 'object' ? String(x.name ?? '').trim() : String(x).trim()
  );

  let scope: QtyDiscountRule['scope'] = 'all';
  let targetIds: string[] = [];
  if (prodIds.length > 0) {
    scope = 'product';
    targetIds = prodIds;
  } else if (catIds.length > 0) {
    scope = 'category';
    targetIds = catIds;
  } else if (brIds.length > 0) {
    scope = 'brand';
    targetIds = brIds;
  } else {
    const inferred = inferSalesDocRuleScope(name, cats, brandNames, prods);
    scope = inferred.scope;
    targetIds = inferred.targetIds;
  }

  if (scope !== 'product' || targetIds.length === 0) return null;
  const structPercent = Number(rec.percent ?? rec.discountPercent ?? rec.discount_percent ?? rec.discount ?? 0);
  const structFixed = Number(rec.fixedAmount ?? rec.discountSum ?? rec.discount_sum ?? rec.discountAmount ?? 0);
  const structBonus = Number(rec.bonusQty ?? rec.bonus_qty ?? rec.bonusQuantity ?? rec.bonus_quantity ?? rec.giftQty ?? rec.gift_qty ?? rec.giftQuantity ?? rec.gift_quantity ?? rec.freeQty ?? rec.free_qty ?? rec.freeQuantity ?? rec.free_quantity ?? rec.rewardQty ?? 0);
  const structMinSum = Number(rec.minSum ?? rec.minSumma ?? rec.min_sum ?? rec.minAmount ?? rec.min_amount ?? rec.minOrderAmount ?? rec.min_order_amount ?? rec.orderMinSum ?? rec.conditionSum ?? rec.condition_sum ?? rec.fromAmount ?? 0);
  const structMinQty = Number(rec.minQty ?? rec.minQuantity ?? rec.min_qty ?? rec.minCount ?? rec.quantity ?? rec.qty ?? rec.buyQty ?? rec.buyQuantity ?? rec.buy_quantity ?? rec.conditionQty ?? rec.condition_quantity ?? 0);
  const structUnit = normalizeUnitFromText(
    typeof rec.unit === 'object' ? rec.unit?.short || rec.unit?.name : rec.unit ?? rec.unitLabel
  );
  const desc = typeof rec.description === 'string' && rec.description.trim() && rec.description.trim() !== rawName
    ? rec.description.trim().slice(0, 160)
    : undefined;

  if (structPercent > 0 && structPercent <= 90) {
    const byAmount = structMinSum > 0 && !(structMinQty > 0);
    return {
      id: `sd_rule_${prefix}_${sdId}`,
      title: name.slice(0, 80),
      scope,
      targetIds,
      basis: byAmount ? 'amount' : 'qty',
      minQty: byAmount ? structMinSum : Math.max(1, structMinQty || 1),
      unitLabel: byAmount ? "so'm" : structUnit,
      percent: Math.round(structPercent * 100) / 100,
      discountType: 'percent',
      badgeLabel: deriveDiscountBadge(name, scope, targetIds, cats, prods),
      description: desc,
      source: 'salesdoc',
      salesDocId: fullSdId,
      active: isActive,
      startDate,
      endDate,
    };
  }

  if (structFixed > 0 && (structMinSum > 0 || structMinQty > 0)) {
    const byAmount = structMinSum > 0 && !(structMinQty > 0);
    return {
      id: `sd_rule_${prefix}_${sdId}`,
      title: name.slice(0, 80),
      scope,
      targetIds,
      basis: byAmount ? 'amount' : 'qty',
      minQty: byAmount ? structMinSum : structMinQty,
      unitLabel: byAmount ? "so'm" : structUnit,
      percent: 0,
      discountType: 'fixed',
      discountValue: Math.round(structFixed),
      badgeLabel: deriveDiscountBadge(name, scope, targetIds, cats, prods),
      description: desc,
      source: 'salesdoc',
      salesDocId: fullSdId,
      active: isActive,
      startDate,
      endDate,
    };
  }

  if (structBonus > 0 && structMinQty > 0) {
    return {
      id: `sd_rule_${prefix}_${sdId}`,
      title: name.slice(0, 80),
      scope,
      targetIds,
      basis: 'qty',
      minQty: structMinQty,
      unitLabel: structUnit,
      percent: 0,
      discountType: 'bonus',
      discountValue: structBonus,
      badgeLabel: deriveDiscountBadge(name, scope, targetIds, cats, prods),
      description: desc,
      source: 'salesdoc',
      salesDocId: fullSdId,
      active: isActive,
      startDate,
      endDate,
    };
  }

  // Standard SalesDoctor getBonus returns { SD_id, name, active } — parse only explicit unambiguous expressions
  const plusMatch = name.match(/\b(\d{1,3})\s*\+\s*(\d{1,2})\b/);
  const buyGetMatch = name.match(/(?:buy|купи|olsangiz|ol)\s+(\d{1,3})[^\d]{1,20}(?:get|получи|sovg['’`]?a|bonus|бесплатно)\s+(\d{1,2})/i);
  const bonusPair = plusMatch || buyGetMatch;
  if (bonusPair) {
    const minQ = Number(bonusPair[1]);
    const freeQ = Number(bonusPair[2]);
    if (minQ > 0 && freeQ > 0) {
      return {
        id: `sd_rule_${prefix}_${sdId}`,
        title: name.slice(0, 80),
        scope,
        targetIds,
        basis: 'qty',
        minQty: minQ,
        unitLabel: structUnit,
        percent: 0,
        discountType: 'bonus',
        discountValue: freeQ,
        badgeLabel: deriveDiscountBadge(name, scope, targetIds, cats, prods),
        description: desc,
        source: 'salesdoc',
        salesDocId: fullSdId,
        active: isActive,
        startDate,
        endDate,
      };
    }
  }

  const pctMatch = name.match(/[-−]?\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*%/);
  if (pctMatch) {
    const pct = Number(pctMatch[1].replace(',', '.'));
    if (pct > 0 && pct <= 90) {
      const amtMatch = name.match(/(\d[\d\s]{2,11})\s*(?:so['’`]?m|sum|сум|uzs)/i);
      const qtyMatch = name.match(/(\d+(?:[.,]\d+)?)\s*(kg|кг|korobka|кор(?:обка)?|quti|dona|шт|qop|қоп|меш(?:ок)?|blok|блок|pachka|пач(?:ка)?|litr|л)\b/i);
      if (amtMatch) {
        const minSum = Number(amtMatch[1].replace(/\s+/g, ''));
        if (minSum > 0) {
          return {
            id: `sd_rule_${prefix}_${sdId}`,
            title: name.slice(0, 80),
            scope,
            targetIds,
            basis: 'amount',
            minQty: minSum,
            unitLabel: "so'm",
            percent: Math.round(pct * 100) / 100,
            discountType: 'percent',
            badgeLabel: deriveDiscountBadge(name, scope, targetIds, cats, prods),
            description: desc,
            source: 'salesdoc',
            salesDocId: fullSdId,
            active: isActive,
            startDate,
            endDate,
          };
        }
      } else if (qtyMatch) {
        const minQ = Number(qtyMatch[1].replace(',', '.'));
        if (minQ > 0) {
          return {
            id: `sd_rule_${prefix}_${sdId}`,
            title: name.slice(0, 80),
            scope,
            targetIds,
            basis: 'qty',
            minQty: minQ,
            unitLabel: normalizeUnitFromText(qtyMatch[2]),
            percent: Math.round(pct * 100) / 100,
            discountType: 'percent',
            badgeLabel: deriveDiscountBadge(name, scope, targetIds, cats, prods),
            description: desc,
            source: 'salesdoc',
            salesDocId: fullSdId,
            active: isActive,
            startDate,
            endDate,
          };
        }
      }
    }
  }

  // Keep active SalesDoctor bonus visible as an informational promo card (never fabricate numbers)
  return {
    id: `sd_rule_${prefix}_${sdId}`,
    title: name.slice(0, 80),
    scope,
    targetIds,
    basis: 'qty',
    minQty: 0,
    unitLabel: 'dona',
    percent: 0,
    discountType: 'info',
    badgeLabel: deriveDiscountBadge(name, scope, targetIds, cats, prods, 'info'),
    description: desc || name,
    source: 'salesdoc',
    salesDocId: fullSdId,
    active: isActive,
    startDate,
    endDate,
  };
}

async function syncSalesDocDiscounts(ctx?: {
  categoriesList?: Category[];
  brandNames?: string[];
  productsList?: Product[];
}): Promise<{ syncedCount: number; bonusesCount: number; note: string }> {
  if (!salesDocState.baseUrl || !salesDocState.login || !salesDocState.password) {
    throw new Error("SalesDoctor ulanish ma'lumotlari kiritilmagan. Avval SalesDoctor bo'limidan ulaning.");
  }
  const cats = ctx?.categoriesList || categories;
  const prods = ctx?.productsList || products;
  const brandNames =
    ctx?.brandNames ||
    Array.from(new Set(prods.map((p) => String(p.brand || '').trim()).filter(Boolean)));

  const discoveredBonuses: SalesDocBonusItem[] = [];
  const syncedRules: QtyDiscountRule[] = [];
  let structuredHits = 0;
  let getBonusSucceeded = false;

  // 1. Official SalesDoctor API v2 method: getBonus (Clever91/salesdoc-api-doc #9.36)
  try {
    let rawBonuses: any[] = [];
    try {
      rawBonuses = await salesDocPaginatedFetch('getBonus', 'data');
    } catch {
      const bonusJson = await salesDocCall('getBonus');
      rawBonuses = extractSalesDocArray(bonusJson, ['data', 'bonus', 'bonuses']);
    }
    getBonusSucceeded = true;
    for (const b of rawBonuses) {
      const sdId = String(b?.SD_id ?? b?.id ?? '').trim();
      const name = String(b?.name ?? b?.title ?? '').trim();
      if (!sdId || !name) continue;
      const active = b?.active !== 'N' && b?.active !== false && b?.active !== 0;
      discoveredBonuses.push({
        sdId: `bonus:${sdId}`,
        csId: b?.CS_id ? String(b.CS_id) : undefined,
        name,
        active,
        rawType: 'bonus',
      });
      if (active) {
        const mapped = mapSalesDocRecordToRule(b, 'bonus', cats, brandNames, prods);
        if (mapped) {
          syncedRules.push(mapped);
          if (getQtyRuleType(mapped) !== 'info') structuredHits += 1;
        }
      }
    }
  } catch (err: any) {
    console.info('SalesDoctor getBonus skipped:', err?.message || 'unavailable');
  }

  // 2. Optional read-only probes for extended tenant discount/action endpoints (standard API v2 may not expose these)
  const extraMethods: Array<{ method: string; prefix: string; keys: string[] }> = [
    { method: 'getDiscount', prefix: 'discount', keys: ['data', 'discount', 'discounts'] },
    { method: 'getDiscounts', prefix: 'discount', keys: ['data', 'discount', 'discounts'] },
    { method: 'getProductDiscount', prefix: 'discount', keys: ['data', 'discount', 'discounts'] },
    { method: 'getSkidka', prefix: 'discount', keys: ['data', 'skidka', 'discount', 'discounts'] },
    { method: 'getSkidkas', prefix: 'discount', keys: ['data', 'skidka', 'skidkas', 'discount', 'discounts'] },
    { method: 'getAction', prefix: 'action', keys: ['data', 'action', 'actions'] },
    { method: 'getActions', prefix: 'action', keys: ['data', 'action', 'actions'] },
    { method: 'getPromotion', prefix: 'promo', keys: ['data', 'promotion', 'promotions'] },
    { method: 'getPromotions', prefix: 'promo', keys: ['data', 'promotion', 'promotions'] },
    { method: 'getPromo', prefix: 'promo', keys: ['data', 'promo', 'promos'] },
  ];
  for (const probe of extraMethods) {
    try {
      const json = await salesDocPaginatedFetch(probe.method, probe.keys?.[0] || 'data');
      const rows = extractSalesDocArray(json, probe.keys);
      for (const rec of rows) {
        const mapped = mapSalesDocRecordToRule(rec, probe.prefix, cats, brandNames, prods);
        if (mapped && mapped.active && !syncedRules.some((r) => r.salesDocId === mapped.salesDocId)) {
          syncedRules.push(mapped);
          if (getQtyRuleType(mapped) !== 'info') structuredHits += 1;
        }
      }
    } catch {
      // Expected on standard SalesDoctor API v2 tenants where only getBonus is exposed
    }
  }

  // Merge: preserve all manual rules (including admin-customized SalesDoctor-linked rules)
  // Also preserve prior auto-synced rules if getBonus temporarily failed and no other probe succeeded
  const manualRules = qtyDiscountRules.filter((r) => r.source !== 'salesdoc');
  const customizedSdIds = new Set(manualRules.map((r) => r.salesDocId).filter(Boolean) as string[]);
  const freshAutoRules = syncedRules.filter((r) => !r.salesDocId || !customizedSdIds.has(r.salesDocId));

  if (getBonusSucceeded || syncedRules.length > 0) {
    qtyDiscountRules = [...freshAutoRules, ...manualRules];
    if (getBonusSucceeded) salesDocState.bonuses = discoveredBonuses;
  }
  salesDocState.lastDiscountSyncAt = new Date().toISOString();
  const activeBonusCount = discoveredBonuses.filter((b) => b.active).length;

  let note = '';
  if (syncedRules.length > 0 && structuredHits === syncedRules.length) {
    note = `SalesDoctor'dan ${syncedRules.length} ta faol chegirma/aksiya avtomatik yuklandi.`;
  } else if (syncedRules.length > 0) {
    const infoCount = syncedRules.length - structuredHits;
    note = `SalesDoctor'dan ${syncedRules.length} ta faol bonus yuklandi (${structuredHits} tasining sharti avtomatik aniqlandi, ${infoCount} tasi faqat nom bilan keldi). Standart SalesDoctor API v2 foizli skitka va bonus miqdorini bermaydi — quyidan skitkalarni kiriting va bonuslarda «Shartini sozlash» tugmasini bosing (yoki SalesDoctor'da nomiga 10+1 / 20 kg -3% yozing).`;
  } else if (!getBonusSucceeded) {
    note = `SalesDoctor API v2 (getBonus) dan javob olinmadi — avvalgi saqlangan chegirmalar o'zgarishsiz qoldi. Chegirma shartlarini quyidan qo'lda qo'shishingiz ham mumkin.`;
  } else {
    note = `SalesDoctor API v2 (getBonus) da faol aksiya topilmadi. Standart API v2 foizli skitkalarni bermaganligi sababli ularni quyidan bir marta kiriting — bazada doimiy saqlanadi.`;
  }

  salesDocState.lastDiscountSyncNote = note;
  salesDocState.syncedCounts.discounts = syncedRules.length;
  return { syncedCount: syncedRules.length, bonusesCount: activeBonusCount, note };
}

async function runFullSalesDocSync(): Promise<SalesDocConfigStatus> {
  if (activeFullSalesDocSyncPromise) {
    return activeFullSalesDocSyncPromise;
  }
  const job = runFullSalesDocSyncInternal().finally(() => {
    if (activeFullSalesDocSyncPromise === job) {
      activeFullSalesDocSyncPromise = null;
    }
  });
  activeFullSalesDocSyncPromise = job;
  return job;
}

async function runFullSalesDocSyncInternal(): Promise<SalesDocConfigStatus> {
  try {
    // Acquire a single verified session token before parallel reference calls
    await ensureSalesDocAuth();
    const prevPurchaseKeys = getPurchasePriceKeySet();

    // 1. References: Categories, Units, Brands, PriceTypes, Warehouses
    const [sdCategories, sdUnits, sdBrands, sdPriceTypes, sdWarehouses] = await Promise.all([
      salesDocPaginatedFetch('getProductCategory', 'productCategory').catch(() => []),
      salesDocPaginatedFetch('getUnit', 'unit').catch(() => []),
      salesDocPaginatedFetch('getBrand', 'brand').catch(() => []),
      salesDocPaginatedFetch('getPriceType', 'priceType'),
      salesDocPaginatedFetch('getWarehouse', 'warehouse'),
    ]);

    const unitMap = new Map<string, any>();
    sdUnits.forEach((u: any) => {
      if (u.SD_id) unitMap.set(`sd:${u.SD_id}`, u);
      if (u.CS_id) unitMap.set(`cs:${u.CS_id}`, u);
      if (u.code_1C) unitMap.set(`c1:${u.code_1C}`, u);
    });

    const brandMap = new Map<string, any>();
    sdBrands.forEach((b: any) => {
      if (b.SD_id) brandMap.set(`sd:${b.SD_id}`, b);
      if (b.CS_id) brandMap.set(`cs:${b.CS_id}`, b);
    });

    const existingHiddenCategoryIds = new Set(
      categories.filter((c) => Boolean(c.isHidden)).map((c) => c.id)
    );
    // Admin belgilagan TOP kategoriyalar sinxronlashdan keyin ham saqlanadi
    const existingTopCategoryIds = new Set(
      categories.filter((c) => Boolean(c.isTop)).map((c) => c.id)
    );
    // Admin yuklagan kategoriya rasmlari sinxronlashdan keyin ham saqlanadi
    const existingCategoryImages = new Map(
      categories.filter((c) => Boolean((c as any).imageUrl)).map((c) => [c.id, String((c as any).imageUrl)] as [string, string])
    );

    const activeCategories: Category[] = sdCategories
      .filter((c: any) => c.active !== 'N')
      .map((c: any) => {
        const catId = `sd_cat_${c.SD_id}`;
        return {
          id: catId,
          nameUz: c.name || 'Kategoriyasiz',
          nameRu: c.name || 'Без категории',
          nameEn: c.name || 'Uncategorized',
          icon: 'Package',
          slug: String(c.SD_id),
          isHidden: existingHiddenCategoryIds.has(catId),
          isTop: existingTopCategoryIds.has(catId),
          ...(existingCategoryImages.has(catId) ? { imageUrl: existingCategoryImages.get(catId) } : {}),
          salesDocId: String(c.SD_id),
          salesDocCode1C: c.code_1C ? String(c.code_1C) : undefined,
        };
      });

    // Update available price types
    const activeSdPriceTypes = sdPriceTypes.filter((pt: any) => pt.active !== 'N');
    salesDocState.availablePriceTypes = activeSdPriceTypes.map((pt: any) => ({
      SD_id: String(pt.SD_id),
      CS_id: pt.CS_id ? String(pt.CS_id) : undefined,
      name: pt.name || `Narx #${pt.SD_id}`,
      type: pt.type,
      active: pt.active,
    }));

    const preferredSale = pickPreferredSalePriceType(activeSdPriceTypes, salesDocState.priceTypeId);
    if (preferredSale) {
      salesDocState.priceTypeId = String(preferredSale.SD_id);
      salesDocState.priceTypeName = preferredSale.name || '';
    } else {
      salesDocState.priceTypeId = '';
      salesDocState.priceTypeName = '';
    }

    const mappedPriceTypes: PriceType[] = activeSdPriceTypes.map((pt: any) => {
      const sdId = String(pt.SD_id);
      const isPurchase = isPurchasePriceType(pt);
      return {
        id: `sd_pt_${sdId}`,
        nameUz: pt.name || `Narx ${sdId}`,
        code: `sd_${sdId}`,
        defaultMarkupPercent: 0,
        isDefaultClientPrice: !isPurchase && sdId === salesDocState.priceTypeId,
        description: isPurchase ? 'Kirim / Tannarx (SalesDoctor)' : 'Sotuv narxi (SalesDoctor)',
        salesDocId: sdId,
        salesDocCode1C: pt.code_1C ? String(pt.code_1C) : undefined,
      };
    });

    // Update Warehouses -> Branches
    const activeWarehouses = sdWarehouses.filter((w: any) => w.active !== 'N');
    salesDocState.availableWarehouses = activeWarehouses.map((w: any) => ({
      SD_id: String(w.SD_id),
      CS_id: w.CS_id ? String(w.CS_id) : undefined,
      name: w.name || `Ombor #${w.SD_id}`,
      active: w.active,
    }));

    if (!salesDocState.warehouseId && activeWarehouses.length > 0) {
      salesDocState.warehouseId = String(activeWarehouses[0].SD_id);
      salesDocState.warehouseName = activeWarehouses[0].name || '';
    }

    const mappedBranches: Branch[] = activeWarehouses.map((w: any, idx: number) => {
      const whId = String(w.SD_id);
      return {
        id: `sd_wh_${whId}`,
        name: w.name || `Ombor #${whId}`,
        city: '',
        address: w.name || '',
        lat: 0,
        lng: 0,
        phone: '',
        isMain: salesDocState.warehouseId ? whId === salesDocState.warehouseId : idx === 0,
        activeCouriers: 0,
        dailyRevenue: 0,
        salesDocId: whId,
        salesDocCode1C: w.code_1C ? String(w.code_1C) : undefined,
      };
    });

    // 2. Products
    const sdProducts = await salesDocPaginatedFetch('getProduct', 'product');

    // 3. Prices per active priceType (real SalesDoctor getPrice calls; selected sale price type fetched first)
    const pricesByProductSdId = new Map<string, Record<string, number>>();
    const pricesByProductCode1C = new Map<string, Record<string, number>>();
    const discountPriceByProductSdId = new Map<string, number>();
    const fetchedPriceTypeKeys = new Set<string>();
    const failedPriceTypes: Array<{ id: string; name: string; reason: string }> = [];

    const extractPriceEntries = (priceJson: any): any[] => {
      const r = priceJson?.result;
      if (Array.isArray(r)) return r;
      if (r && Array.isArray(r.price)) return r.price;
      if (r && Array.isArray(r.prices)) return r.prices;
      if (r && typeof r === 'object') {
        const firstArr = Object.values(r).find((v) => Array.isArray(v));
        if (Array.isArray(firstArr)) return firstArr;
      }
      return [];
    };

    const fetchPricesForSelector = async (selector: Record<string, string>): Promise<any[]> => {
      const firstJson = await salesDocCall('getPrice', { priceType: selector }, undefined, 2);
      const collected = [...extractPriceEntries(firstJson)];
      const total = Number(firstJson?.pagination?.total || 0);
      const pageLimit = Number(firstJson?.pagination?.limit || 500);
      if (total > collected.length && collected.length > 0 && pageLimit > 0) {
        let page = 2;
        while (page <= 50 && collected.length < total) {
          const nextJson = await salesDocCall('getPrice', { priceType: selector, limit: pageLimit, page }, undefined, 2);
          const nextItems = extractPriceEntries(nextJson);
          if (nextItems.length === 0) break;
          collected.push(...nextItems);
          page += 1;
        }
      }
      return collected;
    };

    const orderedPriceTypes = [...activeSdPriceTypes].sort((a: any, b: any) => {
      const aSelected = String(a.SD_id) === salesDocState.priceTypeId ? 0 : 1;
      const bSelected = String(b.SD_id) === salesDocState.priceTypeId ? 0 : 1;
      if (aSelected !== bSelected) return aSelected - bSelected;
      const aPurch = isPurchasePriceType(a) ? 1 : 0;
      const bPurch = isPurchasePriceType(b) ? 1 : 0;
      return aPurch - bPurch;
    });

    const activeSdProductCount = sdProducts.filter((p: any) => p.active !== 'N').length;

    for (const pt of orderedPriceTypes) {
      const ptSdId = String(pt.SD_id);
      const ptKey = `sd_${ptSdId}`;
      const ptName = String(pt.name || ptSdId);
      const isSelectedSale = ptSdId === salesDocState.priceTypeId && !isPurchasePriceType(pt);
      try {
        let rawList: any[] = [];
        let lastErr: any = null;
        try {
          rawList = await fetchPricesForSelector({ SD_id: ptSdId });
        } catch (err) {
          lastErr = err;
        }

        // Extra retry with forced fresh token & alternate identifiers for the primary sale price type
        if (isSelectedSale && (lastErr || (rawList.length === 0 && activeSdProductCount > 0))) {
          await new Promise((r) => setTimeout(r, 400));
          try {
            await ensureSalesDocAuth(salesDocState.token || undefined);
            rawList = await fetchPricesForSelector({ SD_id: ptSdId });
            lastErr = null;
          } catch (err) {
            lastErr = err;
          }
          if ((lastErr || rawList.length === 0) && pt.CS_id && String(pt.CS_id) !== ptSdId) {
            try {
              const alt = await fetchPricesForSelector({ CS_id: String(pt.CS_id) });
              if (alt.length > 0) {
                rawList = alt;
                lastErr = null;
              }
            } catch (err) {
              if (!lastErr) lastErr = err;
            }
          }
          if ((lastErr || rawList.length === 0) && pt.code_1C) {
            try {
              const alt = await fetchPricesForSelector({ code_1C: String(pt.code_1C) });
              if (alt.length > 0) {
                rawList = alt;
                lastErr = null;
              }
            } catch (err) {
              if (!lastErr) lastErr = err;
            }
          }
        }

        if (lastErr) {
          throw lastErr;
        }

        // Treat an unexpectedly empty response on a sale price type as failed so cached prices aren't wiped
        if (rawList.length === 0 && activeSdProductCount > 0 && !isPurchasePriceType(pt)) {
          failedPriceTypes.push({ id: ptSdId, name: ptName, reason: "bo'sh ro'yxat qaytdi" });
          console.warn(`SalesDoctor getPrice warning for priceType ${ptSdId} (${ptName}): empty list`);
          continue;
        }

        fetchedPriceTypeKeys.add(ptKey);
        rawList.forEach((entry: any) => {
          const prodSd = entry?.product?.SD_id ? String(entry.product.SD_id) : '';
          const prod1C = entry?.product?.code_1C ? String(entry.product.code_1C) : '';
          const parsedPrice = Number(entry?.price);
          const numericPrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0;
          const entryDiscountPrice = Number(entry?.discountPrice ?? entry?.discount_price ?? entry?.salePrice ?? 0);
          if (prodSd) {
            if (!pricesByProductSdId.has(prodSd)) pricesByProductSdId.set(prodSd, {});
            pricesByProductSdId.get(prodSd)![ptKey] = numericPrice;
            if (isSelectedSale && Number.isFinite(entryDiscountPrice) && entryDiscountPrice > 0 && entryDiscountPrice < numericPrice) {
              discountPriceByProductSdId.set(prodSd, entryDiscountPrice);
            }
          }
          if (prod1C) {
            if (!pricesByProductCode1C.has(prod1C)) pricesByProductCode1C.set(prod1C, {});
            pricesByProductCode1C.get(prod1C)![ptKey] = numericPrice;
          }
        });
      } catch (priceErr: any) {
        const reason = priceErr?.message || formatSalesDocErrorMessage(priceErr, 'unknown');
        failedPriceTypes.push({ id: ptSdId, name: ptName, reason });
        console.warn(`SalesDoctor getPrice warning for priceType ${ptSdId}:`, reason);
      }
    }

    // 4. Stock per warehouse (real SalesDoctor getStock call)
    const stockMapBySdId = new Map<string, Record<string, number>>();
    try {
      const stockJson = await salesDocCall('getStock');
      const whList: any[] = Array.isArray(stockJson?.result?.warehouse)
        ? stockJson.result.warehouse
        : [];
      whList.forEach((wh: any) => {
        const whBranchId = `sd_wh_${wh.SD_id}`;
        const whProds: any[] = Array.isArray(wh.products) ? wh.products : [];
        whProds.forEach((sp: any) => {
          const prodSdId = String(sp.SD_id);
          if (!stockMapBySdId.has(prodSdId)) stockMapBySdId.set(prodSdId, {});
          stockMapBySdId.get(prodSdId)![whBranchId] = Number(sp.quantity) || 0;
        });
      });
    } catch (stockErr: any) {
      console.warn(
        'SalesDoctor getStock warning:',
        stockErr?.message || formatSalesDocErrorMessage(stockErr, 'unknown')
      );
    }

    // 5. Clients & Territories (optional non-fatal if account restricts them)
    let syncedClients: Client[] = clients;
    let clientCount = clients.length;
    try {
      let sdClients: any[] = [];
      try {
        sdClients = await salesDocPaginatedFetch('getClient', 'client');
      } catch {
        const cliFallback = await salesDocCall('getClient');
        const resObj = cliFallback?.result;
        sdClients = Array.isArray(resObj)
          ? resObj
          : Array.isArray(resObj?.client)
          ? resObj.client
          : [];
      }
      if (sdClients.length > 0) {
        syncedClients = sdClients
          .filter((c: any) => c.active !== 'N')
          .map((c: any) => ({
            id: `sd_cli_${c.SD_id}`,
            companyName: c.firmName || c.name || `Do'kon #${c.SD_id}`,
            inn: c.inn ? String(c.inn) : '',
            contactName: c.name || c.firmName || '',
            phone: c.tel || '',
            address: [c.address, c.waymark].filter(Boolean).join(' • '),
            lat: c.lat ? Number(c.lat) : undefined,
            lng: c.lon ? Number(c.lon) : undefined,
            assignedAgentName: '',
            creditLimit: 0,
            currentDebt: 0,
            status: 'active' as const,
            territoryId: c.territory?.city?.SD_id ? `sd_city_${c.territory.city.SD_id}` : undefined,
            salesDocId: String(c.SD_id),
            salesDocCode1C: c.code_1C ? String(c.code_1C) : undefined,
          }));
        clientCount = syncedClients.length;
      }
    } catch (cliErr: any) {
      console.info(
        'SalesDoctor getClient skipped (optional/restricted):',
        cliErr?.message || formatSalesDocErrorMessage(cliErr, 'unavailable')
      );
    }

    let syncedTerritories: Territory[] = territories;
    let territoryCount = territories.length;
    try {
      let terJson: any;
      try {
        terJson = await salesDocCall('getTerritory');
      } catch {
        terJson = await salesDocCall('getTerritory', { limit: 500, page: 1 });
      }
      const regions: any[] = Array.isArray(terJson?.result?.region) ? terJson.result.region : [];
      const cities: any[] = Array.isArray(terJson?.result?.city)
        ? terJson.result.city
        : Array.isArray(terJson?.result)
        ? terJson.result
        : [];
      if (cities.length > 0) {
        syncedTerritories = cities
          .filter((c) => c.active !== 'N')
          .map((c) => ({
            id: `sd_city_${c.SD_id}`,
            name: c.name || `Hudud #${c.SD_id}`,
            code: String(c.SD_id),
            description: regions.find((r) => String(r.SD_id) === String(c.region?.SD_id))?.name || '',
            active: true,
            salesDocId: String(c.SD_id),
          }));
        territoryCount = syncedTerritories.length;
      }
    } catch (terErr: any) {
      console.info(
        'SalesDoctor getTerritory skipped (optional/restricted):',
        terErr?.message || formatSalesDocErrorMessage(terErr, 'unavailable')
      );
    }

    // Build final real products list
    const purchaseKeys = getPurchasePriceKeySet(activeSdPriceTypes, mappedPriceTypes);
    for (const pk of prevPurchaseKeys) purchaseKeys.add(pk);
    const purchasePt = activeSdPriceTypes.find((pt: any) => isPurchasePriceType(pt));
    const purchaseKey = purchasePt ? `sd_${purchasePt.SD_id}` : '';
    const defaultClientKey =
      salesDocState.priceTypeId && !purchaseKeys.has(`sd_${salesDocState.priceTypeId}`)
        ? `sd_${salesDocState.priceTypeId}`
        : '';
    const defaultPriceTypeFailed = Boolean(defaultClientKey && !fetchedPriceTypeKeys.has(defaultClientKey));

    const existingCustomImagesById = new Map<string, string>();
    const existingHiddenProductIds = new Set<string>();
    const existingTopProductIds = new Set<string>();
    const existingPromoProductIds = new Set<string>();
    const existingDiscountPriceById = new Map<string, number>();
    const existingPricesById = new Map<string, Record<string, number>>();
    const existingSalePriceById = new Map<string, number>();
    const existingCostPriceById = new Map<string, number>();
    for (const oldProd of products) {
      if (oldProd.image && oldProd.image.startsWith('data:image/')) {
        existingCustomImagesById.set(oldProd.id, oldProd.image);
      }
      if (oldProd.isHidden) {
        existingHiddenProductIds.add(oldProd.id);
      }
      if (oldProd.isPopular) {
        existingTopProductIds.add(oldProd.id);
      }
      if (oldProd.isPromotional) {
        existingPromoProductIds.add(oldProd.id);
      }
      if (oldProd.discountPrice && oldProd.discountPrice > 0) {
        existingDiscountPriceById.set(oldProd.id, oldProd.discountPrice);
      }
      if (oldProd.prices && typeof oldProd.prices === 'object') {
        existingPricesById.set(oldProd.id, { ...oldProd.prices });
      }
      if (Number.isFinite(Number(oldProd.price)) && Number(oldProd.price) > 0) {
        existingSalePriceById.set(oldProd.id, Number(oldProd.price));
      }
      if (Number.isFinite(Number(oldProd.costPrice)) && Number(oldProd.costPrice) > 0) {
        existingCostPriceById.set(oldProd.id, Number(oldProd.costPrice));
      }
    }

    const mappedProducts: Product[] = sdProducts
      .filter((p: any) => p.active !== 'N')
      .map((p: any) => {
        const sdId = String(p.SD_id);
        const prodId = `sd_prod_${sdId}`;
        const code1C = p.code_1C ? String(p.code_1C) : '';
        const catId = p.category?.SD_id ? `sd_cat_${p.category.SD_id}` : '';
        const matchedUnit =
          (p.unit?.SD_id && unitMap.get(`sd:${p.unit.SD_id}`)) ||
          (p.unit?.CS_id && unitMap.get(`cs:${p.unit.CS_id}`)) ||
          (p.unit?.code_1C && unitMap.get(`c1:${p.unit.code_1C}`));
        const matchedBrand =
          (p.brand?.SD_id && brandMap.get(`sd:${p.brand.SD_id}`)) ||
          (p.brand?.CS_id && brandMap.get(`cs:${p.brand.CS_id}`));

        const oldPrices = existingPricesById.get(prodId) || {};
        const freshPrices: Record<string, number> = {
          ...(code1C ? pricesByProductCode1C.get(code1C) : {}),
          ...(pricesByProductSdId.get(sdId) || {}),
        };
        const prodPrices: Record<string, number> = {};
        // Preserve previously cached prices for any priceType that failed to fetch in this sync
        for (const [k, v] of Object.entries(oldPrices)) {
          if (!fetchedPriceTypeKeys.has(k) && Number.isFinite(Number(v)) && Number(v) > 0) {
            prodPrices[k] = Number(v);
          }
        }
        for (const [k, v] of Object.entries(freshPrices)) {
          if (Number.isFinite(Number(v)) && Number(v) >= 0) {
            prodPrices[k] = Number(v);
          }
        }

        const matchesPurchasePrice = (val: number): boolean => {
          if (!(val > 0)) return false;
          for (const pk of purchaseKeys) {
            const pv = Number(prodPrices[pk] ?? oldPrices[pk] ?? 0);
            if (pv > 0 && pv === val) return true;
          }
          const oldCost = existingCostPriceById.get(prodId) || 0;
          return oldCost > 0 && oldCost === val;
        };

        const freshDefault =
          defaultClientKey && freshPrices[defaultClientKey] !== undefined ? Number(freshPrices[defaultClientKey]) : undefined;
        const cachedDefault =
          defaultClientKey && oldPrices[defaultClientKey] !== undefined ? Number(oldPrices[defaultClientKey]) : undefined;

        let salePrice = 0;
        if (freshDefault !== undefined && Number.isFinite(freshDefault) && freshDefault > 0) {
          salePrice = freshDefault;
        } else if (defaultPriceTypeFailed && cachedDefault !== undefined && Number.isFinite(cachedDefault) && cachedDefault > 0) {
          salePrice = cachedDefault;
        } else if (defaultPriceTypeFailed) {
          const prevPrice = existingSalePriceById.get(prodId) || 0;
          if (prevPrice > 0 && !matchesPurchasePrice(prevPrice)) {
            salePrice = prevPrice;
          }
        }

        let costPrice = 0;
        if (purchaseKey && prodPrices[purchaseKey] !== undefined) {
          costPrice = Number(prodPrices[purchaseKey]) || 0;
        } else {
          for (const pk of purchaseKeys) {
            if (Number(prodPrices[pk]) > 0) {
              costPrice = Number(prodPrices[pk]);
              break;
            }
          }
        }

        // Detect optional item-level discount from SalesDoctor getPrice/getProduct, else keep admin manual promo
        const sdDiscPrice =
          discountPriceByProductSdId.get(sdId) ||
          Number(p.discountPrice ?? p.discount_price ?? 0);
        const sdDiscPct = Number(p.discountPercent ?? p.discount_percent ?? p.discount ?? 0);
        let finalDiscountPrice: number | undefined;
        if (sdDiscPrice > 0 && sdDiscPrice < salePrice) {
          finalDiscountPrice = Math.round(sdDiscPrice);
        } else if (sdDiscPct > 0 && sdDiscPct < 100 && salePrice > 0) {
          finalDiscountPrice = Math.round(salePrice * (1 - sdDiscPct / 100));
        } else {
          const prevDisc = existingDiscountPriceById.get(prodId);
          if (prevDisc && prevDisc < salePrice) finalDiscountPrice = prevDisc;
        }
        const isPromoFlag =
          Boolean(finalDiscountPrice && finalDiscountPrice < salePrice) ||
          p.isPromo === true ||
          p.isPromo === 'Y' ||
          p.isAction === true ||
          p.isAction === 'Y' ||
          existingPromoProductIds.has(prodId);

        const stockObj = stockMapBySdId.get(sdId) || {};
        mappedBranches.forEach((b) => {
          if (stockObj[b.id] === undefined) stockObj[b.id] = 0;
        });

        const imgMeta = extractSalesDocProductImageMeta(p);
        const sdBuiltImage = buildSalesDocProductImageUrl(p);
        const preservedManualImage = !sdBuiltImage ? existingCustomImagesById.get(prodId) || '' : '';

        return {
          id: prodId,
          sku: code1C || sdId,
          barcode: p.barCode ? String(p.barCode) : '',
          nameUz: p.name || `Mahsulot #${sdId}`,
          nameRu: p.name || `Товар #${sdId}`,
          nameEn: p.name || `Product #${sdId}`,
          categoryId: catId,
          brand: matchedBrand?.name || '',
          price: Number(salePrice) || 0,
          ...(finalDiscountPrice ? { discountPrice: finalDiscountPrice } : {}),
          costPrice: Number(costPrice) || 0,
          prices: prodPrices,
          unit: mapSalesDocUnit(matchedUnit?.short, matchedUnit?.name),
          image: sdBuiltImage || preservedManualImage,
          description: p.description_uz || p.description_ru || p.description || '',
          expiryDays: 0,
          isHidden: existingHiddenProductIds.has(prodId),
          isPopular: existingTopProductIds.has(prodId),
          isPromotional: isPromoFlag,
          stockByBranch: stockObj,
          minStockAlert: 10,
          tags: [],
          salesDocId: sdId,
          salesDocCode1C: code1C || undefined,
          salesDocImageId: imgMeta.imageID || (p.imageID ? String(p.imageID) : undefined),
          ...(Number(p.weight) > 0 ? { weight: Number(p.weight) } : {}),
          ...(Number(p.packQuantity) > 0 ? { packQuantity: Number(p.packQuantity) } : {}),
        };
      });

    // Replace server ERP stores cleanly with genuine SalesDoctor data
    categories = activeCategories;
    priceTypes = mappedPriceTypes;
    branches = mappedBranches;
    products = mappedProducts;
    if (clientCount > 0) clients = syncedClients;
    if (territoryCount > 0) {
      territories = syncedTerritories;
      systemSettings.territories = syncedTerritories;
    }

    // Download & cache SalesDoctor product images locally so they never depend on external URLs
    const photoResult = await prefetchSalesDocPhotos(mappedProducts);

    // Sync SalesDoctor discounts & bonus programs (non-fatal)
    let discountSyncCount = 0;
    try {
      const sdBrandNames = sdBrands.map((b: any) => String(b?.name || '').trim()).filter(Boolean);
      const discRes = await syncSalesDocDiscounts({
        categoriesList: activeCategories,
        brandNames: sdBrandNames,
        productsList: mappedProducts,
      });
      discountSyncCount = discRes.syncedCount;
    } catch (discErr: any) {
      console.warn('SalesDoctor discount sync skipped:', discErr?.message || discErr);
    }

    let priceSyncWarning: string | null = null;
    const defaultPtFailedInfo = failedPriceTypes.find((f) => `sd_${f.id}` === defaultClientKey);
    const missingSalePriceCount = mappedProducts.filter((p) => !(Number(p.price) > 0)).length;
    const selectedPtLabel = salesDocState.priceTypeName || salesDocState.priceTypeId || 'Asosiy sotuv narxi';
    if (!defaultClientKey) {
      priceSyncWarning =
        "SalesDoctor'da sotuv narxi turi topilmadi (faqat kirim/prixod narxlari bor). Kirim narxlari mijozlarga chiqarilmadi.";
    } else if (defaultPtFailedInfo) {
      priceSyncWarning =
        missingSalePriceCount > 0
          ? `«${selectedPtLabel}» sotuv narxini yuklab bo'lmadi (${defaultPtFailedInfo.reason}). Kirim (prixod) narxi qo'llanmadi; ${missingSalePriceCount} ta mahsulotda sotuv narxi yo'q — qayta sinxronlang.`
          : `«${selectedPtLabel}» sotuv narxini yuklab bo'lmadi (${defaultPtFailedInfo.reason}). Avvalgi sotuv narxlari saqlab qolindi — qayta sinxronlang.`;
    } else if (mappedProducts.length > 0 && missingSalePriceCount === mappedProducts.length) {
      priceSyncWarning = `«${selectedPtLabel}» turi bo'yicha birorta ham sotuv narxi (> 0) kelmadi. SalesDoctor'da narx turini tekshirib qayta sinxronlang.`;
    } else if (failedPriceTypes.length > 0) {
      const failedNames = failedPriceTypes.map((f) => f.name || f.id).join(', ');
      priceSyncWarning = `Qo'shimcha narx turi yuklanmadi (${failedNames}); avvalgi qiymatlari saqlab qolindi.`;
    }

    salesDocState.connected = true;
    salesDocState.lastSyncAt = new Date().toISOString();
    salesDocState.lastSyncError = priceSyncWarning;
    salesDocState.syncedCounts = {
      categories: activeCategories.length,
      products: mappedProducts.length,
      units: sdUnits.length,
      brands: sdBrands.length,
      warehouses: mappedBranches.length,
      clients: clientCount,
      territories: territoryCount,
      priceTypes: mappedPriceTypes.length,
      discounts: discountSyncCount,
    };

    addAuditLog(
      'SALESDOC_SYNC',
      'SalesDoctor',
      `SalesDoctor bilan real sinxronizatsiya bajarildi: ${mappedProducts.length} mahsulot, ${discountSyncCount} aksiya/bonus, ${photoResult.cached}/${photoResult.totalWithImages} rasm saqlandi`
    );

    saveCatalogCache();
    return getSafeSalesDocStatus();
  } catch (err: any) {
    salesDocState.lastSyncError = err?.message || 'SalesDoctor sinxronizatsiya xatosi';
    throw err;
  }
}

// --- TELEGRAM BOT API HELPERS --- //
async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  replyMarkup?: any,
  replyToMessageId?: number
) {
  if (!TELEGRAM_BOT_TOKEN || !chatId) return null;
  try {
    const body: any = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };
    if (replyMarkup) body.reply_markup = replyMarkup;
    if (replyToMessageId) body.reply_to_message_id = replyToMessageId;
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await res.json();
  } catch (err) {
    console.error('Telegram sendMessage Error:', err);
    return null;
  }
}

async function sendTelegramLocation(
  chatId: string | number,
  latitude: number,
  longitude: number,
  replyToMessageId?: number
) {
  if (!TELEGRAM_BOT_TOKEN || !chatId) return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  try {
    const body: any = {
      chat_id: chatId,
      latitude,
      longitude,
    };
    if (replyToMessageId) body.reply_to_message_id = replyToMessageId;
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendLocation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await res.json();
  } catch (err) {
    console.error('Telegram sendLocation Error:', err);
    return null;
  }
}

async function readGuideVideoBuffer(): Promise<{ buffer: Buffer; mimeType: string } | null> {
  try {
    if (fs.existsSync(GUIDE_VIDEO_PATH)) {
      const buf = fs.readFileSync(GUIDE_VIDEO_PATH);
      if (buf.length > 0) {
        return { buffer: buf, mimeType: GUIDE_VIDEO_MIME_TYPE || 'video/mp4' };
      }
    }
  } catch {
    // ignore disk read failure
  }
  if (isTursoConfigured()) {
    try {
      await ensureTursoSchema();
      const res = await tursoPipeline([
        {
          sql: 'SELECT mime_type, data_base64 FROM sd_photos WHERE image_id = ? LIMIT 1',
          args: [{ type: 'text', value: TURSO_GUIDE_VIDEO_KEY }],
        },
      ]);
      const row = res[0]?.rows?.[0];
      if (row && row[1]) {
        const buf = Buffer.from(row[1], 'base64');
        const mimeType = row[0] || GUIDE_VIDEO_MIME_TYPE || 'video/mp4';
        try {
          if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
          fs.writeFileSync(GUIDE_VIDEO_PATH, buf);
        } catch {
          // ignore
        }
        HAS_UPLOADED_GUIDE_VIDEO = true;
        GUIDE_VIDEO_MIME_TYPE = mimeType;
        return { buffer: buf, mimeType };
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function hasConfiguredGuideVideo(): boolean {
  return Boolean(GUIDE_VIDEO_FILE_ID || GUIDE_VIDEO_URL || HAS_UPLOADED_GUIDE_VIDEO || fs.existsSync(GUIDE_VIDEO_PATH));
}

async function sendTelegramGuideVideo(chatId: string | number, appUrl?: string): Promise<boolean> {
  if (!TELEGRAM_BOT_TOKEN || !chatId) return false;
  const caption =
    `🎬 <b>Botdan foydalanish yo'riqnomasi</b>\n\n` +
    `1️⃣ Mahsulotni tanlab savatga qo'shing\n` +
    `2️⃣ Telefon raqamingiz va joylashuvingizni yuboring\n` +
    `3️⃣ Buyurtmani tasdiqlang — operator darhol qabul qiladi!`;

  const replyMarkup =
    appUrl && appUrl.startsWith('http')
      ? { inline_keyboard: [[{ text: '🛒 Mijoz Katalogini Ochish', web_app: { url: appUrl } }]] }
      : undefined;

  // Strategy 1: Cached Telegram file_id or HTTPS URL
  const directVideoRef = GUIDE_VIDEO_FILE_ID || GUIDE_VIDEO_URL;
  if (directVideoRef) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendVideo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          video: directVideoRef,
          caption,
          parse_mode: 'HTML',
          supports_streaming: true,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      });
      const json: any = await res.json();
      if (json?.ok) {
        if (json?.result?.video?.file_id && !GUIDE_VIDEO_FILE_ID) {
          GUIDE_VIDEO_FILE_ID = String(json.result.video.file_id);
          saveCatalogCache();
        }
        return true;
      }
    } catch (err) {
      console.error('Telegram sendVideo URL/file_id error:', err);
    }
  }

  // Strategy 2: Uploaded binary video file from disk / Turso
  const videoData = await readGuideVideoBuffer();
  if (videoData && videoData.buffer.length > 0) {
    try {
      const form = new FormData();
      form.append('chat_id', String(chatId));
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      form.append('supports_streaming', 'true');
      if (replyMarkup) {
        form.append('reply_markup', JSON.stringify(replyMarkup));
      }
      const blob = new Blob([new Uint8Array(videoData.buffer)], { type: videoData.mimeType || 'video/mp4' });
      form.append('video', blob, GUIDE_VIDEO_FILE_NAME || 'ndgroup_qollanma.mp4');
      const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendVideo`, {
        method: 'POST',
        body: form,
      });
      const json: any = await res.json();
      if (json?.ok) {
        if (json?.result?.video?.file_id) {
          GUIDE_VIDEO_FILE_ID = String(json.result.video.file_id);
          saveCatalogCache();
        }
        return true;
      }
    } catch (err) {
      console.error('Telegram sendVideo upload error:', err);
    }
  }

  return false;
}

function parseCoordinatesFromText(raw?: string): { lat: number; lng: number } | null {
  if (!raw) return null;
  const match = raw.match(/(-?\d{1,2}\.\d{3,8})\s*,\s*(-?\d{1,3}\.\d{3,8})/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function resolveOrderCoordinates(order: Order): { lat: number; lng: number } | null {
  const rawLat = Number(order.deliveryAddress?.lat);
  const rawLng = Number(order.deliveryAddress?.lng);
  if (
    order.deliveryAddress?.lat !== undefined &&
    order.deliveryAddress?.lng !== undefined &&
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng) &&
    Math.abs(rawLat) <= 90 &&
    Math.abs(rawLng) <= 180 &&
    (rawLat !== 0 || rawLng !== 0)
  ) {
    return { lat: rawLat, lng: rawLng };
  }

  const parsedText = parseCoordinatesFromText(order.deliveryAddress?.address) || parseCoordinatesFromText(order.deliveryAddress?.notes);
  if (parsedText) return parsedText;

  if (order.customerTelegramId) {
    const tgProf = telegramUserProfiles.get(String(order.customerTelegramId));
    if (tgProf && Number.isFinite(tgProf.lat) && Number.isFinite(tgProf.lng)) {
      return { lat: Number(tgProf.lat), lng: Number(tgProf.lng) };
    }
  }

  const matchedClient = clients.find(
    (c) =>
      (order.clientId && c.id === order.clientId) ||
      (order.customerPhone && c.phone && order.customerPhone.replace(/\D/g, '').slice(-9) === c.phone.replace(/\D/g, '').slice(-9))
  );
  if (matchedClient && Number.isFinite(matchedClient.lat) && Number.isFinite(matchedClient.lng)) {
    return { lat: Number(matchedClient.lat), lng: Number(matchedClient.lng) };
  }
  return null;
}

async function notifyAdminNewOrder(order: Order) {
  const activeAdmins = telegramAdmins.filter((a) => a.active && a.chatId.trim() !== '');
  if (!TELEGRAM_BOT_TOKEN || activeAdmins.length === 0) return;

  const itemsText = order.items
    .map((it) => `• <b>${it.productName}</b> x${it.quantity} (${it.totalPrice.toLocaleString()} UZS)`)
    .join('\n');

  const adminUrl = getAdminPanelUrl();
  const coords = resolveOrderCoordinates(order);
  const locationLine = coords
    ? `\n🛰 <b>Geolokatsiya:</b> <code>${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}</code>\n` +
      `🗺 <a href="https://maps.google.com/?q=${coords.lat},${coords.lng}">Google Maps</a> · ` +
      `<a href="https://yandex.uz/maps/?pt=${coords.lng},${coords.lat}&z=16&l=map">Yandex Maps</a>`
    : `\n⚠️ <b>Geolokatsiya:</b> Mijoz tomonidan yuborilmagan`;

  const escHtml = (s: string) =>
    String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const discountLines: string[] = [];
  if (order.appliedQtyDiscounts && order.appliedQtyDiscounts.length > 0) {
    order.appliedQtyDiscounts.forEach((d) => {
      if (d.discountType === 'bonus') {
        discountLines.push(`• ${escHtml(d.title)}: +${d.bonusQty || 1} ${escHtml(d.bonusProductName || 'bonus')}`);
      } else {
        discountLines.push(
          `• ${escHtml(d.title)}${d.percent > 0 ? ` (−${d.percent}%)` : ''}: −${formatUzs(d.amount)} so'm`
        );
      }
    });
  } else if (order.discountTotal > 0) {
    discountLines.push(`• Chegirma${order.promoCode ? ` (${escHtml(order.promoCode)})` : ''}: −${formatUzs(order.discountTotal)} so'm`);
  }
  const discountBlock =
    discountLines.length > 0 ? `🎁 <b>Chegirma va aksiyalar:</b>\n${discountLines.join('\n')}\n` : '';

  const message =
    `🚨 <b>YANGI MIJOZ BUYURTMASI!</b>\n\n` +
    `🆔 <b>Buyurtma #:</b> ${order.orderNumber}\n` +
    `🏪 <b>Mijoz / Do'kon:</b> ${escHtml(order.customerName)} (${escHtml(order.customerPhone || 'Tel kiritilmagan')})\n` +
    `📍 <b>Manzil:</b> ${escHtml(order.deliveryAddress?.address || '-')}` +
    locationLine +
    `\n💳 <b>To'lov:</b> ${order.paymentMethod.toUpperCase()}\n\n` +
    `🛒 <b>Mahsulotlar:</b>\n${itemsText}\n\n` +
    discountBlock +
    `💵 <b>Jami Summa:</b> ${order.finalTotal.toLocaleString()} UZS\n` +
    `⏱ <b>Vaqt:</b> ${new Date(order.createdAt).toLocaleTimeString('uz-UZ')}`;

  const inline_keyboard: any[] = [
    [
      { text: '✅ Qabul qilish', callback_data: `accept_${order.id}` },
      { text: '🚚 Yetkazishga berish', callback_data: `courier_${order.id}` },
    ],
  ];
  if (coords) {
    inline_keyboard.push([
      { text: '📍 Xaritada ochish (Google Maps)', url: `https://maps.google.com/?q=${coords.lat},${coords.lng}` },
    ]);
  }
  if (adminUrl.startsWith('http')) {
    inline_keyboard.push([{ text: '🏢 Admin Panelni Ochish', url: adminUrl }]);
  }

  for (const admin of activeAdmins) {
    const sent: any = await sendTelegramMessage(admin.chatId, message, { inline_keyboard });
    if (coords) {
      await sendTelegramLocation(admin.chatId, coords.lat, coords.lng, sent?.result?.message_id);
    }
  }
}

function getGeminiClient(overrideApiKey?: string) {
  const apiKey = (overrideApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err: any = new Error(
      "AI kaliti ulanmagan. Admin panel → «Sozlamalar» → «AI kaliti» bo'limida API kalitingizni saqlang."
    );
    err.status = 400;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatAiErrorMessage(err: any): string {
  const raw = String(err?.message || err || '');
  const status = Number(err?.status || err?.code || 0);
  if (status === 403 || /PERMISSION_DENIED|ACCESS_DENIED|Permission denied on the service/i.test(raw)) {
    return "AI API kalitiga ruxsat berilmagan (403). Admin panel → «Sozlamalar» → «AI kaliti» bo'limida Google AI Studio (yoki OpenAI / Groq) API kalitini tekshirib qayta saqlang.";
  }
  if (status === 401 || /API_KEY_INVALID|invalid api key|incorrect api key|unauthorized/i.test(raw)) {
    return "AI API kaliti yaroqsiz. Admin panel → «Sozlamalar» → «AI kaliti» bo'limidan to'g'ri kalitni kiriting.";
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(raw)) {
    return "AI so'rov limiti vaqtincha tugadi (429). Biroz kuting yoki boshqa API kalit ulang.";
  }
  if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return "AI serveri hozir vaqtincha band. Bir necha soniyadan so'ng qayta urinib ko'ring.";
  }
  if (status === 404 || /NOT_FOUND/i.test(raw)) {
    return "Tanlangan AI modeli topilmadi (404). Admin panel → «Sozlamalar» → «AI kaliti» bo'limida kalitni qayta saqlab ko'ring.";
  }
  return raw || "AI xizmatiga ulanib bo'lmadi.";
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  maxAttempts = 3
) {
  let lastErr: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || '');
      const status = Number(err?.status || err?.code || 0);
      const isTransient = status === 503 || status === 429 || /503|429|UNAVAILABLE|high demand|overloaded/i.test(msg);
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 700));
    }
  }
  throw lastErr;
}

async function runWithTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || '');
      const status = Number(err?.status || err?.code || 0);
      const isTransient = status === 503 || status === 429 || /503|429|UNAVAILABLE|high demand|overloaded/i.test(msg);
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 700));
    }
  }
  throw lastErr;
}

function toLowerJsonSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(toLowerJsonSchema);
  const out: any = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'type' && typeof v === 'string') {
      out[k] = v.toLowerCase();
    } else {
      out[k] = toLowerJsonSchema(v);
    }
  }
  return out;
}

async function callGeminiText(ai: GoogleGenAI, opts: { model: string; system?: string; prompt: string }): Promise<string> {
  try {
    const interaction = await runWithTransientRetry(() =>
      ai.interactions.create({
        model: opts.model,
        input: opts.prompt,
        ...(opts.system ? { system_instruction: opts.system } : {}),
        store: false,
      })
    );
    return interaction.output_text || '';
  } catch (err: any) {
    const msg = String(err?.message || '');
    const status = Number(err?.status || err?.code || 0);
    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
      throw err;
    }
    const response = await generateContentWithRetry(ai, {
      model: opts.model,
      contents: opts.prompt,
      ...(opts.system ? { config: { systemInstruction: opts.system } } : {}),
    });
    return response.text || '';
  }
}

async function callGeminiJson(ai: GoogleGenAI, opts: { model: string; system?: string; prompt: string; geminiSchema?: any }): Promise<any> {
  try {
    const interaction = await runWithTransientRetry(() =>
      ai.interactions.create({
        model: opts.model,
        input: opts.prompt,
        ...(opts.system ? { system_instruction: opts.system } : {}),
        store: false,
        response_format: opts.geminiSchema
          ? { type: 'text', mime_type: 'application/json', schema: toLowerJsonSchema(opts.geminiSchema) }
          : { type: 'text', mime_type: 'application/json' },
      })
    );
    return extractJsonObject(interaction.output_text || '{}');
  } catch (err: any) {
    const msg = String(err?.message || '');
    const status = Number(err?.status || err?.code || 0);
    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
      throw err;
    }
    const response = await generateContentWithRetry(ai, {
      model: opts.model,
      contents: opts.prompt,
      config: {
        ...(opts.system ? { systemInstruction: opts.system } : {}),
        responseMimeType: 'application/json',
        ...(opts.geminiSchema ? { responseSchema: opts.geminiSchema } : {}),
      },
    });
    return extractJsonObject(response.text || '{}');
  }
}

// ================= UNIVERSAL AI PROVAYDER (admin kiritgan kalit bo'yicha) ================= //
type AiKind = 'gemini' | 'openai' | 'anthropic';
const AI_PROVIDERS: Record<AiProviderId, { label: string; kind: AiKind; baseUrl: string; prefer: RegExp[] }> = {
  gemini: {
    label: 'Google Gemini',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    prefer: [
      /^gemini-3\.5-flash-lite$/i,
      /^gemini-4-hydrogen$/i,
      /^gemini-4-argon$/i,
      /^gemini-4-neon$/i,
      /^gemini-3\./i,
      /^gemini-4-/i,
      /^gemini-2\.5-flash$/i,
      /flash-lite/i,
      /flash/i,
      /gemini/i,
    ],
  },
  openai: { label: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', prefer: [/^gpt-4o-mini$/i, /^gpt-4\.1-mini$/i, /^gpt-4o$/i, /^gpt-/i] },
  anthropic: { label: 'Anthropic Claude', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', prefer: [/haiku/i, /sonnet/i, /claude/i] },
  groq: { label: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', prefer: [/llama-3\.3-70b/i, /llama/i, /./] },
  openrouter: { label: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', prefer: [/^openai\/gpt-4o-mini$/i, /^google\/gemini.*flash/i, /:free$/i, /./] },
  deepseek: { label: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', prefer: [/^deepseek-chat$/i, /deepseek/i] },
  xai: { label: 'xAI Grok', kind: 'openai', baseUrl: 'https://api.x.ai/v1', prefer: [/grok.*mini/i, /grok/i] },
  mistral: { label: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', prefer: [/mistral-small-latest/i, /mistral-large-latest/i, /mistral/i] },
};

/** Kalit ko'rinishidan qaysi provayder bo'lishi mumkinligini taxmin qiladi (keyin haqiqiy so'rov bilan tekshiriladi). */
function guessAiProviders(key: string): AiProviderId[] {
  const k = key.trim();
  if (k.startsWith('sk-ant-')) return ['anthropic'];
  if (k.startsWith('sk-or-')) return ['openrouter'];
  if (k.startsWith('AIza')) return ['gemini'];
  if (k.startsWith('gsk_')) return ['groq'];
  if (k.startsWith('xai-')) return ['xai'];
  if (/^sk-(proj|svcacct|admin)-/.test(k)) return ['openai'];
  if (k.startsWith('sk-')) return ['openai', 'deepseek'];
  return ['gemini', 'mistral', 'openai', 'deepseek', 'groq', 'anthropic', 'openrouter'];
}

function aiAuthHeaders(provider: AiProviderId, key: string): Record<string, string> {
  const kind = AI_PROVIDERS[provider].kind;
  if (kind === 'anthropic') return { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  if (kind === 'gemini') return { 'x-goog-api-key': key };
  return { Authorization: 'Bearer ' + key };
}

async function fetchWithTimeout(url: string, init: RequestInit, ms = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

/** Provayderning modellar ro'yxatini olib, eng mosini (va zaxiralarini) tanlaydi. Kalit noto'g'ri bo'lsa xato tashlaydi. */
async function listProviderModels(provider: AiProviderId, key: string): Promise<string[]> {
  const p = AI_PROVIDERS[provider];
  if (provider === 'openrouter') {
    const authRes = await fetchWithTimeout(p.baseUrl + '/auth/key', { headers: aiAuthHeaders(provider, key) }, 15000);
    if (!authRes.ok) {
      const err: any = new Error("OpenRouter: " + authRes.status + " (API kalit noto'g'ri yoki faol emas)");
      err.status = authRes.status;
      throw err;
    }
  }
  const res = await fetchWithTimeout(p.baseUrl + '/models', { headers: aiAuthHeaders(provider, key) }, 15000);
  if (!res.ok) {
    const suffix = res.status === 403 && p.kind === 'gemini'
      ? " (Kalitda Generative Language API ruxsati yo'q — Google AI Studio'dan yangi kalit yarating)"
      : '';
    const err: any = new Error(p.label + ': ' + res.status + suffix);
    err.status = res.status;
    throw err;
  }
  const data: any = await res.json().catch(() => ({}));
  let ids: string[] = [];
  if (p.kind === 'gemini') {
    ids = (data.models || [])
      .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m: any) => String(m.name || '').replace(/^models\//, ''));
  } else {
    ids = (data.data || data.models || []).map((m: any) => String(m.id || m.name || ''));
  }
  ids = ids.filter(Boolean).filter((id) => !/embed|whisper|tts|audio|image|dall-e|moderation|vision-only|guard|realtime|transcribe|robotics|computer-use|deep-research/i.test(id));
  if (ids.length === 0) throw new Error(p.label + ': matn modeli topilmadi');
  const ordered: string[] = [];
  for (const rx of p.prefer) {
    for (const id of ids) {
      if (rx.test(id) && !ordered.includes(id)) ordered.push(id);
    }
  }
  for (const id of ids) {
    if (!ordered.includes(id)) ordered.push(id);
  }
  return ordered;
}

async function pingAiModel(provider: AiProviderId, key: string, model: string): Promise<void> {
  const p = AI_PROVIDERS[provider];
  if (p.kind === 'gemini') {
    const ai = getGeminiClient(key);
    await callGeminiText(ai, { model, prompt: 'OK' });
    return;
  }
  if (p.kind === 'anthropic') {
    const res = await fetchWithTimeout(
      p.baseUrl + '/messages',
      {
        method: 'POST',
        headers: { ...aiAuthHeaders(provider, key), 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'OK' }] }),
      },
      15000
    );
    if (!res.ok) {
      const err: any = new Error(p.label + ' ' + res.status + ': ' + (await res.text()).slice(0, 200));
      err.status = res.status;
      throw err;
    }
    return;
  }
  const res = await fetchWithTimeout(
    p.baseUrl + '/chat/completions',
    {
      method: 'POST',
      headers: { ...aiAuthHeaders(provider, key), 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'OK' }] }),
    },
    15000
  );
  if (!res.ok) {
    const err: any = new Error(p.label + ' ' + res.status + ': ' + (await res.text()).slice(0, 200));
    err.status = res.status;
    throw err;
  }
}

/** Kalitni tekshiradi: provayderni aniqlaydi, modelni tanlaydi va haqiqiy javob olib sinaydi. */
async function detectAiProvider(key: string, preferredModel?: string): Promise<{ provider: AiProviderId; model: string }> {
  const errors: string[] = [];
  for (const provider of guessAiProviders(key)) {
    let authenticatedList = false;
    try {
      let models: string[] = [];
      try {
        models = await listProviderModels(provider, key);
        authenticatedList = true;
      } catch (listErr: any) {
        if (provider === 'gemini' && Number(listErr?.status || 0) === 404) {
          models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
        } else {
          throw listErr;
        }
      }

      const candidates = preferredModel?.trim()
        ? [preferredModel.trim()]
        : provider === 'gemini'
        ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', ...models].filter((v, idx, arr) => arr.indexOf(v) === idx).slice(0, 8)
        : [
            ...models.slice(0, 3),
            ...(provider === 'openrouter' ? models.filter((m) => /:free$/i.test(m)).slice(0, 3) : []),
          ].filter((v, idx, arr) => arr.indexOf(v) === idx);

      let lastModelErr: any;
      for (const candidate of candidates) {
        try {
          await pingAiModel(provider, key, candidate);
          return { provider, model: candidate };
        } catch (mErr: any) {
          lastModelErr = mErr;
          const status = Number(mErr?.status || mErr?.code || 0);
          if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(String(mErr?.message || ''))) {
            break;
          }
        }
      }
      if (authenticatedList) {
        throw new Error(AI_PROVIDERS[provider].label + ': ' + formatAiErrorMessage(lastModelErr));
      }
      throw lastModelErr || new Error(AI_PROVIDERS[provider].label + ': model javob bermadi');
    } catch (err: any) {
      if (authenticatedList) {
        throw err;
      }
      errors.push(String(err?.message || err));
    }
  }
  throw new Error("Kalit hech bir AI xizmatida ishlamadi (" + errors.join('; ') + ')');
}

function getAiConfigStatus(): AiConfigStatus {
  if (aiConfig.apiKey && aiConfig.provider) {
    return {
      configured: true,
      provider: aiConfig.provider,
      providerLabel: AI_PROVIDERS[aiConfig.provider]?.label || aiConfig.provider,
      model: aiConfig.model || null,
      keyHint: '••••' + aiConfig.apiKey.slice(-4),
      source: 'admin',
      verifiedAt: aiConfig.verifiedAt,
      lastError: aiConfig.lastError,
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return { configured: true, provider: 'gemini', providerLabel: 'Google Gemini (server muhiti)', model: 'gemini-4-hydrogen', keyHint: null, source: 'env' };
  }
  return { configured: false, provider: null, providerLabel: null, model: null, keyHint: null, source: 'none' };
}

function extractJsonObject(text: string): any {
  const t = String(text || '').trim();
  try {
    return JSON.parse(t);
  } catch {
    const s = t.indexOf('{');
    const e = t.lastIndexOf('}');
    if (s >= 0 && e > s) return JSON.parse(t.slice(s, e + 1));
    throw new Error('AI javobi JSON emas');
  }
}

/** Tanlangan provayder orqali matn javobi oladi. Admin kaliti bo'lmasa — server GEMINI_API_KEY. */
async function aiGenerateText(opts: { system: string; prompt: string }): Promise<string> {
  if (!aiConfig.apiKey || !aiConfig.provider) {
    const ai = getGeminiClient();
    return callGeminiText(ai, { model: 'gemini-4-hydrogen', system: opts.system, prompt: opts.prompt });
  }

  const provider = aiConfig.provider;
  const p = AI_PROVIDERS[provider];
  const key = aiConfig.apiKey;
  const model = aiConfig.model;

  if (p.kind === 'gemini') {
    const ai = getGeminiClient(key);
    return callGeminiText(ai, { model: model || 'gemini-3.5-flash-lite', system: opts.system, prompt: opts.prompt });
  }

  if (p.kind === 'anthropic') {
    const res = await fetchWithTimeout(p.baseUrl + '/messages', {
      method: 'POST',
      headers: { ...aiAuthHeaders(provider, key), 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1500, system: opts.system, messages: [{ role: 'user', content: opts.prompt }] }),
    });
    if (!res.ok) {
      const err: any = new Error(p.label + ' ' + res.status + ': ' + (await res.text()).slice(0, 300));
      err.status = res.status;
      throw err;
    }
    const data: any = await res.json();
    return (data.content || []).map((c: any) => c.text || '').join('');
  }

  const res = await fetchWithTimeout(p.baseUrl + '/chat/completions', {
    method: 'POST',
    headers: { ...aiAuthHeaders(provider, key), 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: opts.system },
        { role: 'user', content: opts.prompt },
      ],
    }),
  });
  if (!res.ok) {
    const err: any = new Error(p.label + ' ' + res.status + ': ' + (await res.text()).slice(0, 300));
    err.status = res.status;
    throw err;
  }
  const data: any = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

/** Tanlangan provayder orqali JSON javob oladi. Admin kaliti bo'lmasa — avvalgidek server GEMINI_API_KEY. */
async function aiGenerateJson(opts: { system: string; prompt: string; geminiSchema?: any }): Promise<any> {
  if (!aiConfig.apiKey || !aiConfig.provider) {
    const ai = getGeminiClient();
    return callGeminiJson(ai, {
      model: 'gemini-4-hydrogen',
      system: opts.system,
      prompt: opts.prompt,
      geminiSchema: opts.geminiSchema,
    });
  }

  const provider = aiConfig.provider;
  const p = AI_PROVIDERS[provider];
  const key = aiConfig.apiKey;
  const model = aiConfig.model;
  const system = opts.system + "\n\nJavobni FAQAT bitta JSON obyekt ko'rinishida qaytaring, boshqa matnsiz.";

  if (p.kind === 'gemini') {
    const ai = getGeminiClient(key);
    return callGeminiJson(ai, {
      model: model || 'gemini-3.5-flash-lite',
      system,
      prompt: opts.prompt,
      geminiSchema: opts.geminiSchema,
    });
  }

  if (p.kind === 'anthropic') {
    const res = await fetchWithTimeout(p.baseUrl + '/messages', {
      method: 'POST',
      headers: { ...aiAuthHeaders(provider, key), 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1500, system, messages: [{ role: 'user', content: opts.prompt }] }),
    });
    if (!res.ok) {
      const err: any = new Error(p.label + ' ' + res.status + ': ' + (await res.text()).slice(0, 300));
      err.status = res.status;
      throw err;
    }
    const data: any = await res.json();
    const text = (data.content || []).map((c: any) => c.text || '').join('');
    return extractJsonObject(text);
  }

  // OpenAI-mos API'lar: OpenAI, Groq, OpenRouter, DeepSeek, xAI, Mistral
  const call = async (withJsonMode: boolean) =>
    fetchWithTimeout(p.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { ...aiAuthHeaders(provider, key), 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: opts.prompt },
        ],
        ...(withJsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
  let res = await call(true);
  if (res.status === 400) res = await call(false);
  if (!res.ok) {
    const err: any = new Error(p.label + ' ' + res.status + ': ' + (await res.text()).slice(0, 300));
    err.status = res.status;
    throw err;
  }
  const data: any = await res.json();
  return extractJsonObject(data.choices?.[0]?.message?.content || '');
}

function addAuditLog(action: string, module: AuditLog['module'], details: string, userName = 'Admin') {
  const newLog: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: 'usr_active',
    userName,
    action,
    module,
    details,
    ipAddress: '127.0.0.1',
  };
  auditLogs.unshift(newLog);
  if (auditLogs.length > 200) auditLogs.pop();
}

// =========================================================================
// PUBLIC AUTH & TELEGRAM GATE DISCOVERY ENDPOINTS
// =========================================================================

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    time: new Date().toISOString(),
    system: 'Namdistribution group (NDGROUP) ERP',
  });
});

// ND Group yangi doira logosi (shior bilan) — ilovaning hamma joyida shu manzildan olinadi
const ND_LOGO_WEBP_BASE64 = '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';
const ND_LOGO_BUFFER = Buffer.from(ND_LOGO_WEBP_BASE64, 'base64');
app.get('/brand/nd-logo.webp', (_req, res) => {
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(ND_LOGO_BUFFER);
});

app.get('/api/public/bot-info', (_req, res) => {
  res.json({
    companyName: systemSettings.companyName || 'Namdistribution group',
    badge: 'NDGROUP',
    botConfigured: Boolean(TELEGRAM_BOT_TOKEN),
    // Bot hali getMe qilinmagan bo'lsa ham brauzerdan kelgan mijozni rasmiy botga yo'naltirish uchun
    botUsername: cachedBotInfo?.username || process.env.NDGROUP_TELEGRAM_BOT_USERNAME || 'ndgroup_sales_bot',
    botFirstName: cachedBotInfo?.first_name || null,
    hasGuideVideo: hasConfiguredGuideVideo(),
  });
});

app.get('/api/public/guide-video', async (req, res) => {
  if (GUIDE_VIDEO_URL && GUIDE_VIDEO_URL.startsWith('http')) {
    return res.redirect(302, GUIDE_VIDEO_URL);
  }
  const videoData = await readGuideVideoBuffer();
  if (!videoData || videoData.buffer.length === 0) {
    return res.status(404).json({ error: 'NO_GUIDE_VIDEO', message: "Yo'riqnoma video hali yuklanmagan." });
  }
  const total = videoData.buffer.length;
  const range = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', videoData.mimeType || 'video/mp4');
  res.setHeader('Cache-Control', 'public, max-age=3600');

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match && match[1] ? Math.min(Number(match[1]), total - 1) : 0;
    const end = match && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
    const chunk = videoData.buffer.subarray(start, end + 1);
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', chunk.length);
    return res.send(chunk);
  }

  res.setHeader('Content-Length', total);
  return res.send(videoData.buffer);
});

app.post('/api/admin/login', (req, res) => {
  const loginInput = String(req.body?.login || '').trim().toLowerCase();
  const passwordInput = String(req.body?.password || '');

  if (!loginInput || !passwordInput) {
    return res.status(400).json({ error: 'Login va parol kiritilishi shart.' });
  }

  const matched = staffMembers.find(
    (st) =>
      st.status === 'active' &&
      (st.role === 'super_admin' || st.role === 'manager' || st.role === 'accountant') &&
      (st.login?.toLowerCase() === loginInput || (loginInput === 'admin' && st.role === 'super_admin'))
  );

  if (!matched) {
    return res.status(401).json({ error: "Login yoki parol noto'g'ri!" });
  }

  const storedHash = staffPasswordHashes.get(matched.id);
  const envPass = process.env.ADMIN_PASSCODE;
  const isPassValid = storedHash
    ? verifyPassword(passwordInput, storedHash)
    : Boolean(envPass && passwordInput === envPass);

  if (!isPassValid) {
    return res.status(401).json({ error: "Login yoki parol noto'g'ri!" });
  }

  const token = crypto.randomBytes(32).toString('hex');
  const session: AdminSession = {
    token,
    staffId: matched.id,
    login: matched.login || 'admin',
    name: matched.name,
    role: matched.role,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  };
  adminSessions.set(token, session);
  addAuditLog('ADMIN_LOGIN', 'Security', `Admin tizimga kirdi: ${matched.name}`, matched.name);

  res.json({
    token,
    user: sanitizeStaff(matched),
  });
});

app.post('/api/admin/logout', (req, res) => {
  const session = getActiveAdminSession(req);
  if (session) {
    adminSessions.delete(session.token);
  }
  res.json({ success: true });
});

app.get('/api/admin/me', requireAdminAuth, (req, res) => {
  const session = (req as any).adminSession as AdminSession;
  res.json({ authenticated: true, user: session });
});

// =========================================================================
// CLIENT MINI APP & ADMIN SHARED READ ENDPOINTS (Gated: Telegram InitData or Admin)
// =========================================================================

app.get('/api/branches', requireTelegramOrAdmin, (_req, res) => {
  res.json(branches);
});

function getDisabledCategoryIdSet(): Set<string> {
  return new Set(categories.filter((c) => Boolean(c.isHidden)).map((c) => c.id));
}

function hasAnyPositiveStock(p: Product): boolean {
  const vals = Object.values(p.stockByBranch || {});
  return vals.some((v) => Number(v) > 0);
}

function isProductVisibleToClients(p: Product, disabledCatIds: Set<string>): boolean {
  if (p.isHidden) return false;
  if (p.categoryId && disabledCatIds.has(p.categoryId)) return false;
  return hasAnyPositiveStock(p);
}

app.get('/api/categories', requireTelegramOrAdmin, (req, res) => {
  const isAdmin = Boolean((req as any).adminSession);
  if (isAdmin) {
    return res.json(categories);
  }
  const disabledCatIds = getDisabledCategoryIdSet();
  const visibleProds = products.filter((p) => isProductVisibleToClients(p, disabledCatIds));
  const activeCatWithStock = new Set(visibleProds.map((p) => p.categoryId).filter(Boolean));
  res.json(categories.filter((c) => !c.isHidden && activeCatWithStock.has(c.id)));
});

app.get('/api/products', requireTelegramOrAdmin, (req, res) => {
  const { category, search } = req.query;
  const isAdmin = Boolean((req as any).adminSession);
  const disabledCatIds = getDisabledCategoryIdSet();
  let result = isAdmin
    ? [...products]
    : products.filter((p) => isProductVisibleToClients(p, disabledCatIds));

  if (category && category !== 'all') {
    result = result.filter((p) => p.categoryId === category);
  }

  if (search && typeof search === 'string') {
    const q = search.toLowerCase().trim();
    result = result.filter(
      (p) =>
        p.nameUz.toLowerCase().includes(q) ||
        p.nameRu.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.salesDocId && p.salesDocId.toLowerCase().includes(q)) ||
        (p.salesDocCode1C && p.salesDocCode1C.toLowerCase().includes(q)) ||
        p.brand.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  if (!isAdmin) {
    const purchaseKeys = getPurchasePriceKeySet();
    const clientResult = result.map((p) => {
      const safePrices: Record<string, number> = {};
      if (p.prices && typeof p.prices === 'object') {
        for (const [k, v] of Object.entries(p.prices)) {
          if (!purchaseKeys.has(k)) {
            safePrices[k] = v;
          }
        }
      }
      const { discountPrice, ...rest } = p;
      const safePrice = Number(p.price) > 0 ? Number(p.price) : 0;
      const safeDiscount =
        discountPrice !== undefined && Number(discountPrice) > 0 && Number(discountPrice) < safePrice
          ? Number(discountPrice)
          : undefined;
      return {
        ...rest,
        image: resolveProductImageForResponse(p),
        price: safePrice,
        costPrice: 0,
        prices: safePrices,
        ...(safeDiscount !== undefined ? { discountPrice: safeDiscount } : {}),
      };
    });
    return res.json(clientResult);
  }

  const adminResult = result.map((p) => {
    const safeImg = resolveProductImageForResponse(p);
    return safeImg === p.image ? p : { ...p, image: safeImg };
  });
  res.json(adminResult);
});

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

function escapeHtmlText(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// External-browser dialer landing page for Telegram Mini App (iOS WKWebView blocks direct tel: links)
// Strictly allowlists only the saved official sales phone or an existing order courier phone (never echoes arbitrary input)
app.get('/call', (req, res) => {
  const rawSales = String(systemSettings.contactPhone || '').trim();
  const salesSource =
    rawSales && !/^\+?998\s?90\s?123\s?45\s?67$/.test(rawSales) ? rawSales : '+998 99 362 31 33';
  const salesTel = normalizePhoneForTel(salesSource) || '+998993623133';

  const requestedTel = typeof req.query.phone === 'string' ? normalizePhoneForTel(req.query.phone) : '';
  let resolvedTel = salesTel;
  let isSales = true;
  if (requestedTel && requestedTel !== salesTel) {
    const allowedCourier = orders.some((o) => normalizePhoneForTel(o.courierPhone) === requestedTel);
    if (allowedCourier) {
      resolvedTel = requestedTel;
      isSales = false;
    }
  }
  if (!/^\+\d{7,15}$/.test(resolvedTel)) {
    resolvedTel = '+998993623133';
    isSales = true;
  }

  const displayPhone = formatPhoneDisplay(resolvedTel);
  const label = isSales ? "Savdo bo'limi" : 'Yetkazib beruvchi (Kuryer)';
  const companyName = String(systemSettings.companyName || 'Namdistribution group').trim().slice(0, 80);

  const safeLabel = escapeHtmlText(label);
  const safeCompany = escapeHtmlText(companyName);
  const safeDisplay = escapeHtmlText(displayPhone);
  const safeTel = escapeHtmlText(resolvedTel);

  res
    .status(200)
    .setHeader('Content-Type', 'text/html; charset=utf-8')
    .setHeader('Cache-Control', 'no-store')
    .setHeader('X-Content-Type-Options', 'nosniff')
    .setHeader('Referrer-Policy', 'no-referrer')
    .setHeader('X-Frame-Options', 'DENY')
    .setHeader(
      'Content-Security-Policy',
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )
    .send(`<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${safeLabel} — ND GROUP</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:20px;background:#111318;color:#111318;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  .card{width:100%;max-width:380px;background:#fff;border-radius:24px;padding:28px 22px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.35)}
  .logo{width:68px;height:68px;border-radius:999px;border:3px solid #C8102E;object-fit:cover;background:#fff;padding:2px}
  .brand{margin:12px 0 2px;font-size:18px;font-weight:900;letter-spacing:-.02em}
  .brand span{color:#C8102E}
  .sub{margin:0;font-size:12px;color:#52525b;font-weight:600}
  .role{margin:18px 0 6px;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#71717a}
  .phone{margin:0 0 20px;font-size:26px;font-weight:900;font-variant-numeric:tabular-nums;color:#09090b;user-select:all}
  .btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:52px;border-radius:16px;font-size:15px;font-weight:800;text-decoration:none;border:0;cursor:pointer;margin-top:10px}
  .btn-primary{background:#C8102E;color:#fff}
  .btn-primary:active{background:#9E0B22}
  .btn-sec{background:#f4f4f5;color:#18181b;font-size:14px;min-height:46px}
  .btn-tg{background:#18181b;color:#fff;font-size:14px;min-height:46px}
  .hint{margin:14px 0 0;font-size:12px;color:#71717a;line-height:1.4}
</style>
</head>
<body>
  <main class="card">
    <img class="logo" src="/brand/nd-logo.webp" alt="ND GROUP" />
    <h1 class="brand"><span>ND</span> GROUP</h1>
    <p class="sub">${safeCompany}</p>
    <p class="role">${safeLabel}</p>
    <p class="phone">${safeDisplay}</p>
    <a class="btn btn-primary" href="tel:${safeTel}">Qo'ng'iroq qilish</a>
    <button class="btn btn-sec" type="button" id="copyBtn" data-phone="${safeDisplay}">Raqamni nusxalash</button>
    ${isSales ? '<a class="btn btn-tg" href="https://t.me/ndGroupadmin" rel="noopener noreferrer">Telegram\'da yozish</a>' : ''}
    <p class="hint">Tugmani bossangiz telefon terish oynasi raqam bilan ochiladi.</p>
  </main>
  <script>
    (function(){
      var b=document.getElementById('copyBtn');
      if(!b)return;
      b.addEventListener('click',function(){
        var p=b.getAttribute('data-phone')||'';
        if(navigator.clipboard&&navigator.clipboard.writeText){
          navigator.clipboard.writeText(p).then(function(){b.textContent='Raqam nusxalandi';}).catch(function(){});
        }else{
          var t=document.createElement('textarea');t.value=p;document.body.appendChild(t);t.select();
          try{document.execCommand('copy');b.textContent='Raqam nusxalandi';}catch(e){}
          t.remove();
        }
      });
    })();
  </script>
</body>
</html>`);
});

app.get('/api/settings', requireTelegramOrAdmin, (_req, res) => {
  res.json({ ...systemSettings, territories });
});

app.get('/api/promotions', requireTelegramOrAdmin, (_req, res) => {
  res.json(promotions);
});

// ================= CHEGIRMA VA AKSIYALAR (SalesDoctor + qo'lda) ================= //
function sanitizeQtyRule(body: any, existing?: QtyDiscountRule): QtyDiscountRule | string {
  const scope = ['all', 'category', 'brand', 'product'].includes(body?.scope) ? body.scope : existing?.scope;
  if (!scope) return "Chegirma turi noto'g'ri (barchasi / kategoriya / brend / mahsulot)";
  const targetIds =
    scope === 'all'
      ? []
      : Array.isArray(body?.targetIds)
      ? body.targetIds.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 200)
      : existing?.targetIds || [];
  if (scope !== 'all' && targetIds.length === 0) return 'Kamida bitta kategoriya, brend yoki mahsulot tanlang';

  const discountType: QtyDiscountType = ['percent', 'fixed', 'bonus', 'info'].includes(body?.discountType)
    ? body.discountType
    : existing
    ? getQtyRuleType(existing)
    : 'percent';

  const basis: 'qty' | 'amount' =
    body?.basis === 'amount' || body?.basis === 'qty'
      ? body.basis
      : existing?.basis === 'amount'
      ? 'amount'
      : 'qty';

  const minQty = body?.minQty !== undefined ? Number(body.minQty) : Number(existing?.minQty ?? 0);
  if (discountType !== 'info' && !(minQty > 0)) {
    return basis === 'amount' ? "Minimal summa 0 dan katta bo'lishi kerak" : "Minimal miqdor 0 dan katta bo'lishi kerak";
  }

  let percent = 0;
  let discountValue: number | undefined;
  if (discountType === 'percent') {
    const rawPct = body?.percent !== undefined ? Number(body.percent) : Number(existing?.percent);
    if (!(rawPct > 0 && rawPct <= 90)) return "Foiz 0 dan katta va 90 dan kichik bo'lishi kerak";
    percent = Math.round(rawPct * 100) / 100;
  } else if (discountType === 'fixed' || discountType === 'bonus') {
    const rawVal = body?.discountValue !== undefined ? Number(body.discountValue) : Number(existing?.discountValue);
    if (!(rawVal > 0)) {
      return discountType === 'fixed'
        ? "Chegirma summasi 0 dan katta bo'lishi kerak"
        : "Bonus miqdori 0 dan katta bo'lishi kerak";
    }
    discountValue = discountType === 'fixed' ? Math.round(rawVal) : Math.round(rawVal * 100) / 100;
  }

  const title = String(body?.title ?? existing?.title ?? '').trim().slice(0, 80);
  if (!title) return 'Chegirma nomini yozing';
  const badgeLabelRaw = String(body?.badgeLabel ?? existing?.badgeLabel ?? '').trim().toUpperCase().slice(0, 20);
  const descriptionRaw = String(body?.description ?? existing?.description ?? '').trim().slice(0, 160);
  const bonusProductId = String(body?.bonusProductId ?? existing?.bonusProductId ?? '').trim().slice(0, 80) || undefined;
  const bonusProductName =
    String(body?.bonusProductName ?? existing?.bonusProductName ?? '').trim().slice(0, 80) ||
    (bonusProductId ? products.find((p) => p.id === bonusProductId)?.nameUz : undefined);
  const salesDocId = String(body?.salesDocId ?? existing?.salesDocId ?? '').trim().slice(0, 80) || undefined;
  const dateOk = (d: any) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

  // If admin only toggles active on a SalesDoctor rule, keep source; if editing conditions, mark manual so sync keeps it
  const onlyToggledActive =
    Boolean(existing) &&
    existing?.source === 'salesdoc' &&
    Object.keys(body || {}).every((k) => k === 'active');

  return {
    id: existing?.id || `qd_${Date.now()}`,
    title,
    scope,
    targetIds,
    basis,
    minQty: discountType === 'info' ? 0 : minQty,
    unitLabel: basis === 'amount' ? "so'm" : String(body?.unitLabel ?? existing?.unitLabel ?? '').trim().slice(0, 20) || 'dona',
    percent,
    discountType,
    ...(discountValue !== undefined ? { discountValue } : {}),
    ...(bonusProductId ? { bonusProductId } : {}),
    ...(bonusProductName ? { bonusProductName } : {}),
    ...(badgeLabelRaw ? { badgeLabel: badgeLabelRaw } : {}),
    ...(descriptionRaw ? { description: descriptionRaw } : {}),
    source: onlyToggledActive ? 'salesdoc' : 'manual',
    ...(salesDocId ? { salesDocId } : {}),
    active: typeof body?.active === 'boolean' ? body.active : existing?.active ?? true,
    startDate: dateOk(body?.startDate) ? body.startDate : body?.startDate === '' ? undefined : existing?.startDate,
    endDate: dateOk(body?.endDate) ? body.endDate : body?.endDate === '' ? undefined : existing?.endDate,
  };
}

app.get('/api/qty-discounts', requireTelegramOrAdmin, (req, res) => {
  const isAdmin = Boolean((req as any).adminSession);
  if (isAdmin) return res.json(qtyDiscountRules);
  const today = new Date().toISOString().slice(0, 10);
  res.json(qtyDiscountRules.filter((r) => isQtyRuleActive(r, today)));
});

app.post('/api/qty-discounts', requireAdminAuth, (req, res) => {
  const rule = sanitizeQtyRule(req.body || {});
  if (typeof rule === 'string') return res.status(400).json({ error: rule });
  if (rule.salesDocId) {
    // Replace any auto-synced placeholder for the same SalesDoctor bonus so duplicates never appear
    qtyDiscountRules = qtyDiscountRules.filter((r) => !(r.source === 'salesdoc' && r.salesDocId === rule.salesDocId));
  }
  qtyDiscountRules.unshift(rule);
  addAuditLog('CREATE_QTY_DISCOUNT', 'CRM', `Chegirma qo'shildi: ${rule.title}`);
  saveCatalogCache();
  res.status(201).json(rule);
});

app.put('/api/qty-discounts/:id', requireAdminAuth, (req, res) => {
  const idx = qtyDiscountRules.findIndex((r) => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Chegirma topilmadi' });
  const rule = sanitizeQtyRule(req.body || {}, qtyDiscountRules[idx]);
  if (typeof rule === 'string') return res.status(400).json({ error: rule });
  qtyDiscountRules[idx] = rule;
  addAuditLog('UPDATE_QTY_DISCOUNT', 'CRM', `Chegirma yangilandi: ${rule.title}`);
  saveCatalogCache();
  res.json(rule);
});

app.delete('/api/qty-discounts/:id', requireAdminAuth, (req, res) => {
  const before = qtyDiscountRules.length;
  qtyDiscountRules = qtyDiscountRules.filter((r) => r.id !== req.params.id);
  if (qtyDiscountRules.length === before) return res.status(404).json({ error: 'Chegirma topilmadi' });
  addAuditLog('DELETE_QTY_DISCOUNT', 'CRM', `Chegirma o'chirildi: ${req.params.id}`);
  saveCatalogCache();
  res.json({ success: true });
});

app.get('/api/territories', requireTelegramOrAdmin, (_req, res) => {
  res.json(territories);
});

app.get('/api/partner-brands', requireTelegramOrAdmin, (_req, res) => {
  res.json(partnerBrands);
});

app.get('/api/client/profile', requireTelegramOrAdmin, (req, res) => {
  const tgUser = (req as any).telegramUser;
  const tgId = tgUser?.id ? String(tgUser.id) : '';
  const prof = tgId ? telegramUserProfiles.get(tgId) : undefined;
  res.json({
    phone: prof?.phone || '',
    name: prof?.name || '',
    lat: prof?.lat,
    lng: prof?.lng,
    hasGuideVideo: hasConfiguredGuideVideo(),
  });
});

app.get('/api/orders', requireTelegramOrAdmin, (req, res) => {
  const session = (req as any).adminSession as AdminSession | undefined;
  if (session) {
    return res.json(orders);
  }
  const tgUser = (req as any).telegramUser;
  const tgId = tgUser?.id
    ? String(tgUser.id)
    : (req as any).isQrWebClient
    ? `qr_${(req as any).qrWebClientId}`
    : (req as any).isAiStudioPreview
    ? 'aistudio_preview'
    : '';
  if (!tgId) return res.json([]);
  res.json(orders.filter((o) => o.customerTelegramId === tgId));
});

app.post('/api/orders', requireTelegramOrAdmin, async (req, res) => {
  const o = req.body || {};
  const tgUser = (req as any).telegramUser;
  const requestedItems = Array.isArray(o.items) ? o.items : [];

  if (requestedItems.length === 0) {
    return res.status(400).json({ error: "Buyurtmada kamida 1 ta mahsulot bo'lishi kerak." });
  }

  const branchObj = branches.find((b) => b.id === o.branchId) || branches[0];
  const branchId = branchObj?.id || o.branchId || 'main';
  const branchName = branchObj?.name || 'Asosiy ombor';
  const isAdmin = Boolean((req as any).adminSession);
  const disabledCatIds = getDisabledCategoryIdSet();

  if (!isAdmin) {
    for (const it of requestedItems) {
      const prod = products.find((p) => p.id === it.productId);
      if (!prod) continue;
      if (prod.isHidden || (prod.categoryId && disabledCatIds.has(prod.categoryId))) {
        return res.status(400).json({
          error: 'PRODUCT_DISABLED',
          message: `"${prod.nameUz}" mahsuloti yoki uning kategoriyasi vaqtincha o'chirilgan.`,
        });
      }
      const stockInBranch =
        prod.stockByBranch && prod.stockByBranch[branchId] !== undefined
          ? Number(prod.stockByBranch[branchId]) || 0
          : Object.values(prod.stockByBranch || {}).reduce((sum, v) => sum + (Number(v) || 0), 0);
      if (stockInBranch <= 0) {
        return res.status(400).json({
          error: 'OUT_OF_STOCK',
          message: `"${prod.nameUz}" mahsulotining ombordagi qoldig'i tugagan.`,
        });
      }
      if (!(Number(prod.price) > 0)) {
        return res.status(400).json({
          error: 'PRICE_UNAVAILABLE',
          message: `"${prod.nameUz}" mahsulotining sotuv narxi hali yangilanmagan.`,
        });
      }
    }
  }

  // Authoritative server-side line calculation using synced catalog prices when product exists
  const verifiedItems = requestedItems.map((it: any) => {
    const prod = products.find((p) => p.id === it.productId);
    const qty = Math.max(1, Number(it.quantity) || 1);
    const unitPrice = prod
      ? prod.discountPrice && Number(prod.discountPrice) > 0 && Number(prod.discountPrice) < Number(prod.price)
        ? Number(prod.discountPrice)
        : Number(prod.price)
      : Number(it.unitPrice) || 0;
    return {
      productId: prod?.id || String(it.productId || ''),
      productName: prod?.nameUz || String(it.productName || ''),
      barcode: prod?.barcode || String(it.barcode || ''),
      quantity: qty,
      unitPrice,
      totalPrice: unitPrice * qty,
      image: prod?.image || '',
      selectedSize: it.selectedSize,
      selectedColor: it.selectedColor,
      salesDocProductId: prod?.salesDocId,
    };
  });

  const subtotal = verifiedItems.reduce((sum: number, item: any) => sum + item.totalPrice, 0);
  // Miqdor chegirmasi — faqat serverda hisoblanadi (mijoz yuborgan qiymatga ishonilmaydi)
  const qtyDisc = calcQtyDiscounts(
    qtyDiscountRules,
    verifiedItems.map((it: any) => {
      const prod = products.find((p) => p.id === it.productId);
      return { productId: it.productId, categoryId: prod?.categoryId, brand: prod?.brand, quantity: it.quantity, lineTotal: it.totalPrice };
    })
  );
  // Promo-kod chegirmasi — serverda tekshiriladi (mijoz yuborgan chegirma summasiga ishonilmaydi)
  const isAdminOrder = Boolean((req as any).adminSession);
  const rawPromoCode = String(o.promoCode || '').trim().toUpperCase().slice(0, 40);
  const todayStr = new Date().toISOString().slice(0, 10);
  let verifiedPromoCode: string | undefined;
  let promoDiscount = 0;
  if (rawPromoCode) {
    const matchedPromo = promotions.find(
      (p) =>
        p.active &&
        p.code.toUpperCase() === rawPromoCode &&
        (!p.startDate || todayStr >= p.startDate) &&
        (!p.endDate || todayStr <= p.endDate)
    );
    if (matchedPromo && subtotal >= Number(matchedPromo.minOrderAmount || 0)) {
      verifiedPromoCode = matchedPromo.code.toUpperCase();
      promoDiscount =
        matchedPromo.discountType === 'percent'
          ? Math.round((subtotal * Math.min(90, Math.max(0, Number(matchedPromo.discountValue) || 0))) / 100)
          : Math.max(0, Math.round(Number(matchedPromo.discountValue) || 0));
    }
  } else if (isAdminOrder) {
    promoDiscount = Math.max(0, Math.round(Number(o.discountTotal) || 0));
  }
  const discountTotal = Math.min(subtotal, promoDiscount + qtyDisc.total);
  const deliveryFee = Math.max(0, Number(o.deliveryFee) || 0);
  const finalTotal = Math.max(0, subtotal - discountTotal + deliveryFee);

  const orderNum = `ND-${Date.now().toString().slice(-6)}`;
  const customerTelegramId = tgUser?.id
    ? String(tgUser.id)
    : (req as any).isQrWebClient
    ? `qr_${(req as any).qrWebClientId}`
    : (req as any).isAiStudioPreview
    ? 'aistudio_preview'
    : o.customerTelegramId;

  const tgSavedProfile = customerTelegramId ? telegramUserProfiles.get(String(customerTelegramId)) : undefined;
  const rawLat = o.deliveryAddress?.lat;
  const rawLng = o.deliveryAddress?.lng;
  let resolvedLat =
    rawLat !== undefined && rawLat !== null && rawLat !== '' && Number.isFinite(Number(rawLat))
      ? Number(rawLat)
      : undefined;
  let resolvedLng =
    rawLng !== undefined && rawLng !== null && rawLng !== '' && Number.isFinite(Number(rawLng))
      ? Number(rawLng)
      : undefined;

  if (resolvedLat === undefined || resolvedLng === undefined) {
    const parsedFromAddr =
      parseCoordinatesFromText(String(o.deliveryAddress?.address || '')) ||
      parseCoordinatesFromText(String(o.deliveryAddress?.notes || ''));
    if (parsedFromAddr) {
      resolvedLat = parsedFromAddr.lat;
      resolvedLng = parsedFromAddr.lng;
    } else if (tgSavedProfile && Number.isFinite(tgSavedProfile.lat) && Number.isFinite(tgSavedProfile.lng)) {
      resolvedLat = tgSavedProfile.lat;
      resolvedLng = tgSavedProfile.lng;
    }
  }

  const resolvedPhone = String(o.customerPhone || '').trim() || tgSavedProfile?.phone || '';

  const newOrder: Order = {
    id: `ord_${Date.now()}`,
    orderNumber: orderNum,
    customerId: o.customerId || (customerTelegramId ? `tg_${customerTelegramId}` : undefined),
    customerName:
      String(o.customerName || '').trim() ||
      [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ') ||
      tgSavedProfile?.name ||
      'Mijoz',
    customerPhone: resolvedPhone,
    customerTelegramId,
    branchId,
    branchName,
    items: verifiedItems,
    subtotal,
    discountTotal,
    ...(verifiedPromoCode ? { promoCode: verifiedPromoCode } : {}),
    ...(qtyDisc.applied.length
      ? {
          appliedQtyDiscounts: qtyDisc.applied.map((a) => ({
            ruleId: a.ruleId,
            title: a.title,
            percent: a.percent,
            discountType: a.discountType,
            ...(a.bonusQty ? { bonusQty: a.bonusQty } : {}),
            ...(a.bonusProductName ? { bonusProductName: a.bonusProductName } : {}),
            amount: a.amount,
          })),
        }
      : {}),
    cashbackUsed: 0,
    cashbackEarned: 0,
    deliveryFee,
    finalTotal,
    paymentMethod: o.paymentMethod || 'cash',
    paymentStatus: 'unpaid',
    orderStatus: 'pending',
    deliveryType: o.deliveryType || 'standard',
    deliveryAddress: {
      address:
        String(o.deliveryAddress?.address || '').trim() ||
        (resolvedLat !== undefined && resolvedLng !== undefined ? `GPS: ${resolvedLat}, ${resolvedLng}` : ''),
      lat: resolvedLat,
      lng: resolvedLng,
      notes: o.deliveryAddress?.notes ? String(o.deliveryAddress.notes) : undefined,
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Stock deduction
  verifiedItems.forEach((item: any) => {
    const prod = products.find((p) => p.id === item.productId);
    if (prod && prod.stockByBranch[branchId] !== undefined) {
      prod.stockByBranch[branchId] = Math.max(0, prod.stockByBranch[branchId] - item.quantity);
    }
  });

  // Push to SalesDoctor setOrder if connected and matching SD product/warehouse exist
  if (salesDocState.connected && verifiedItems.some((it: any) => it.salesDocProductId)) {
    try {
      const targetWhSd = branchObj?.salesDocId || salesDocState.warehouseId;
      const orderProducts = verifiedItems
        .filter((it: any) => it.salesDocProductId)
        .map((it: any) => ({
          product: { SD_id: Number(it.salesDocProductId) || it.salesDocProductId },
          quantity: it.quantity,
          price: it.unitPrice,
          discount: Math.min(100, Math.max(0, Number(qtyDisc.linePercentByProductId[it.productId] || 0))),
          returned: 0,
        }));

      const bonusProducts = qtyDisc.applied
        .filter((a) => a.discountType === 'bonus' && a.bonusQty && a.bonusQty > 0 && a.bonusProductId)
        .map((a) => {
          const bp = products.find((p) => p.id === a.bonusProductId);
          return bp?.salesDocId
            ? {
                product: { SD_id: Number(bp.salesDocId) || bp.salesDocId },
                quantity: a.bonusQty,
              }
            : null;
        })
        .filter(Boolean);

      if (orderProducts.length > 0 && targetWhSd) {
        const matchedClient = clients.find(
          (c) =>
            c.salesDocId &&
            ((o.customerId && c.id === o.customerId) ||
              (newOrder.customerPhone && c.phone && newOrder.customerPhone.includes(c.phone.replace(/\D/g, '').slice(-9))))
        );
        const sdPayload: any = {
          code_1C: newOrder.orderNumber,
          status: 1,
          dateCreate: new Date().toISOString().slice(0, 19).replace('T', ' '),
          comment: [
            newOrder.customerName,
            newOrder.customerPhone,
            newOrder.deliveryAddress.address,
            newOrder.deliveryAddress.notes,
            newOrder.promoCode ? `PROMO: ${newOrder.promoCode}` : '',
            newOrder.appliedQtyDiscounts?.length
              ? 'CHEGIRMA: ' +
                newOrder.appliedQtyDiscounts
                  .map((d) =>
                    d.discountType === 'bonus'
                      ? `${d.title} (+${d.bonusQty || 1} ${d.bonusProductName || 'bonus'})`
                      : `${d.title}${d.percent > 0 ? ` −${d.percent}%` : ''} (${formatUzs(d.amount)} so'm)`
                  )
                  .join('; ')
              : '',
          ]
            .filter(Boolean)
            .join(' | '),
          warehouse: { SD_id: Number(targetWhSd) || targetWhSd },
          orderProducts,
          ...(bonusProducts.length > 0 ? { bonusProducts } : {}),
        };
        if (salesDocState.priceTypeId) {
          sdPayload.priceType = { SD_id: Number(salesDocState.priceTypeId) || salesDocState.priceTypeId };
        }
        if (matchedClient?.salesDocId) {
          sdPayload.client = { SD_id: Number(matchedClient.salesDocId) || matchedClient.salesDocId };
        }
        const sdRes = await salesDocCall('setOrder', undefined, { order: [sdPayload] });
        const createdSdId = sdRes?.result?.[0]?.SD_id || sdRes?.result?.order?.[0]?.SD_id;
        if (createdSdId) newOrder.salesDocOrderId = String(createdSdId);
      }
    } catch (sdErr: any) {
      newOrder.salesDocSyncError = sdErr?.message || 'SalesDoctor setOrder xatosi';
      addAuditLog('SALESDOC_ORDER_WARN', 'SalesDoctor', `#${newOrder.orderNumber} SalesDoctor yuborish xatosi: ${newOrder.salesDocSyncError}`);
    }
  }

  orders.unshift(newOrder);
  saveCatalogCache();
  addAuditLog('NEW_ORDER', 'Orders', `Yangi mijoz buyurtmasi: #${newOrder.orderNumber} (${newOrder.finalTotal.toLocaleString()} UZS)`);
  notifyAdminNewOrder(newOrder);
  res.status(201).json(newOrder);
});

// Client Mini App AI Maslahatchi (Real synced SalesDoctor catalog + Gemini 4 Hydrogen)
app.post('/api/client/ai-consultant', requireTelegramOrAdmin, async (req, res) => {
  const rawMessage = String(req.body?.message || '').trim();
  const branchId = typeof req.body?.branchId === 'string' ? req.body.branchId.trim() : '';
  const clientCart = Array.isArray(req.body?.cart) ? req.body.cart.slice(0, 30) : [];
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];

  if (!rawMessage) {
    return res.status(400).json({
      error: 'EMPTY_PROMPT',
      message: 'Savolingizni kiriting.',
    });
  }

  if (rawMessage.length > 1000) {
    return res.status(400).json({
      error: 'PROMPT_TOO_LONG',
      message: "Savol matni juda uzun (maksimal 1000 ta belgi).",
    });
  }

  const disabledCatIds = getDisabledCategoryIdSet();
  const activeClientProducts = products.filter((p) => isProductVisibleToClients(p, disabledCatIds));

  if (activeClientProducts.length === 0) {
    return res.json({
      text: "Hozircha sotuvda mavjud mahsulotlar qolmagan yoki katalog yangilanmoqda. Keyinroq qayta tekshiring.",
      recommendedProducts: [],
    });
  }

  try {
    const categoryNameMap = new Map(categories.filter((c) => !c.isHidden).map((c) => [c.id, c.nameUz]));
    const activeBranch = branches.find((b) => b.id === branchId) || branches[0];

    const tokens = rawMessage
      .toLowerCase()
      .split(/[\s,.;!?]+/)
      .filter((t) => t.length >= 2);

    const scored = activeClientProducts
      .map((p) => {
        const catName = categoryNameMap.get(p.categoryId) || '';
        const branchStock = activeBranch
          ? Number(p.stockByBranch?.[activeBranch.id] ?? 0)
          : Object.values(p.stockByBranch || {}).reduce((a, b) => a + Number(b || 0), 0);
        const haystack = `${p.nameUz} ${p.brand} ${catName} ${p.sku}`.toLowerCase();
        let score = branchStock > 0 ? 5 : 0;
        if (Number(p.price) > 0) score += 2;
        for (const tok of tokens) {
          if (haystack.includes(tok)) score += 25;
        }
        return { p, catName, branchStock, score };
      })
      .filter((x) => x.branchStock > 0);

    scored.sort((a, b) => b.score - a.score || b.branchStock - a.branchStock);

    const contextCatalog = scored.slice(0, 140).map(({ p, catName, branchStock }) => ({
      id: p.id,
      name: p.nameUz,
      brand: p.brand || undefined,
      category: catName || undefined,
      price: p.discountPrice || p.price,
      unit: p.unit || 'dona',
      stock: branchStock,
    }));

    const cartSummary = clientCart
      .map((item: any) => {
        const prod = products.find((p) => p.id === item?.productId);
        return prod
          ? { name: prod.nameUz, qty: Number(item?.quantity) || 1, price: prod.discountPrice || prod.price }
          : null;
      })
      .filter(Boolean);

    const historyText = history
      .map((h: any) => `${h?.role === 'user' ? 'Mijoz' : 'Maslahatchi'}: ${String(h?.text || '').slice(0, 300)}`)
      .join('\n');

    const systemInstruction = `
Siz "Namdistribution group" (NDGROUP) rasmiy Telegram Mini App ilovasining mijozlar uchun "AI Maslahatchi" yordamchisisiz.
Vazifangiz: Hamkor do'konlar va mijozlarga faqat quyida berilgan REAL ombor katalogi asosida o'zbek tilida aniq, samimiy va foydali maslahat berish.

QAT'IY QOIDALAR:
1. FAQAT quyidagi JSON katalogda mavjud mahsulotlarni tavsiya qiling. Hech qachon katalogda yo'q mahsulot, narx yoki qoldiqni o'ylab topmang!
2. Agar mijoz so'ragan mahsulot topilmasa yoki omborda qoldig'i 0 bo'lsa, buni ochiq ayting va o'xshash omborda bor mahsulotlarni taklif qiling.
3. Javob qisqa, tushunarli va amaliy bo'lsin (narxlarni UZS da ko'rsating).
4. "recommendedProductIds" massivida faqat katalogdagi aniq "id" qiymatlarini qaytaring (ko'pi bilan 6 ta eng mos va omborda bor mahsulot).

Faol ombor: ${activeBranch?.name || 'Asosiy ombor'}
Jami katalogdagi mahsulotlar: ${products.length} ta (omborda bori: ${products.filter((p) => Object.values(p.stockByBranch || {}).some((v) => Number(v) > 0)).length} ta)
Mijoz savatchasidagi mahsulotlar: ${cartSummary.length > 0 ? JSON.stringify(cartSummary) : "Bo'sh"}

REAL KATALOG NAMUNASI (${contextCatalog.length} ta eng mos/ombordagi mahsulot):
${JSON.stringify(contextCatalog)}`;

    const promptText = historyText
      ? `Oldingi suhbat:\n${historyText}\n\nMijozning yangi savoli: ${rawMessage}`
      : rawMessage;

    const parsed = await aiGenerateJson({
      system: systemInstruction + '\nJSON tuzilishi: {"reply": "matn", "recommendedProductIds": ["id", ...]}',
      prompt: promptText,
      geminiSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: "Mijoz savoliga o'zbek tilida aniq va foydali maslahat matni.",
            },
            recommendedProductIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Katalogdan tanlangan eng mos mahsulot ID lari (maksimal 6 ta).',
            },
          },
          required: ['reply', 'recommendedProductIds'],
      },
    });

    const rawIds: string[] = Array.isArray(parsed.recommendedProductIds)
      ? parsed.recommendedProductIds.map((id: any) => String(id))
      : [];

    const validProducts: Product[] = [];
    const seen = new Set<string>();
    for (const pid of rawIds) {
      if (seen.has(pid)) continue;
      const found = products.find((p) => p.id === pid);
      if (found) {
        seen.add(pid);
        validProducts.push(found);
      }
      if (validProducts.length >= 6) break;
    }

    res.json({
      text: String(parsed.reply || 'Katalog bo‘yicha tavsiyalar tayyorlandi.'),
      recommendedProducts: validProducts,
    });
  } catch (err: any) {
    console.error('Client AI Consultant error:', err);
    const rawMsg = String(err?.message || '');
    const friendlyMsg = /503|UNAVAILABLE|high demand/i.test(rawMsg)
      ? "AI serveri hozir vaqtincha band. Bir necha soniyadan so'ng qayta urinib ko'ring."
      : /API_KEY|PERMISSION_DENIED|401|403/i.test(rawMsg)
      ? "AI xizmati hozircha ulanmagan. Admin panel → Sozlamalar → AI kaliti bo'limida kalitni kiriting."
      : "AI Maslahatchi xizmatiga vaqtincha ulanib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.";
    res.status(502).json({
      error: 'AI_SERVICE_ERROR',
      message: friendlyMsg,
    });
  }
});

// Safe SalesDoctor image endpoint: serves from local disk cache first, then fetches & caches from SalesDoctor
app.get('/api/salesdoc/photo', async (req, res) => {
  const imageID = typeof req.query.imageID === 'string' ? req.query.imageID.trim() : '';
  const imageUrl = typeof req.query.imageUrl === 'string' ? req.query.imageUrl.trim() : '';

  try {
    if (imageID) {
      if (!isValidSalesDocImageId(imageID)) {
        return res.status(400).json({ error: 'Invalid imageID' });
      }
      const matchedProduct = products.find((p) => p.salesDocImageId === imageID);
      const photo = await fetchAndCacheSalesDocPhoto({
        imageID,
        sdProductId: matchedProduct?.salesDocId,
      });
      if (!photo) return res.status(404).end();
      res.setHeader('Content-Type', photo.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(photo.buffer);
    }

    if (imageUrl) {
      let target: URL;
      try {
        target = new URL(imageUrl);
      } catch {
        return res.status(400).end();
      }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        return res.status(400).end();
      }
      if (isPrivateOrBlockedHost(target.hostname)) {
        return res.status(403).json({ error: 'Manzil ruxsat etilmagan' });
      }

      const expectedRoute = `/api/salesdoc/photo?imageUrl=${encodeURIComponent(imageUrl)}`;
      const isSyncedProductUrl = products.some((p) => p.image === expectedRoute);
      const baseOrigin = salesDocState.baseUrl ? new URL(salesDocState.baseUrl).origin : '';
      const isAllowedHost =
        isSyncedProductUrl ||
        (baseOrigin && target.origin === baseOrigin) ||
        target.hostname.endsWith('.salesdoc.io');

      if (!isAllowedHost) {
        return res.status(403).json({ error: 'Origin ruxsat etilmagan' });
      }

      const photo = await fetchAndCacheSalesDocPhoto({ imageUrl });
      if (!photo) return res.status(404).end();
      res.setHeader('Content-Type', photo.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(photo.buffer);
    }

    return res.status(400).end();
  } catch {
    return res.status(404).end();
  }
});

// =========================================================================
// ADMIN-ONLY ERP MANAGEMENT ENDPOINTS (Protected by requireAdminAuth)
// =========================================================================

app.post('/api/branches', requireAdminAuth, (req, res) => {
  const newBranch: Branch = {
    id: `br_${Date.now()}`,
    name: req.body?.name || 'Yangi ombor',
    city: req.body?.city || '',
    address: req.body?.address || '',
    lat: Number(req.body?.lat) || 0,
    lng: Number(req.body?.lng) || 0,
    phone: req.body?.phone || '',
    isMain: Boolean(req.body?.isMain),
    activeCouriers: Number(req.body?.activeCouriers) || 0,
    dailyRevenue: 0,
  };
  branches.push(newBranch);
  addAuditLog('CREATE_BRANCH', 'Branches', `Yangi ombor/filial qo'shildi: ${newBranch.name}`);
  saveCatalogCache();
  res.status(201).json(newBranch);
});

app.post('/api/products', requireAdminAuth, (req, res) => {
  const pData = req.body || {};
  const nameUz = String(pData.nameUz || '').trim();
  if (!nameUz) {
    return res.status(400).json({ error: 'Mahsulot nomi kiritilishi shart.' });
  }
  const newProduct: Product = {
    id: `prod_${Date.now()}`,
    sku: pData.sku || `SKU-${Date.now().toString().slice(-6)}`,
    barcode: pData.barcode || '',
    nameUz,
    nameRu: pData.nameRu || nameUz,
    nameEn: pData.nameEn || nameUz,
    categoryId: pData.categoryId || '',
    brand: pData.brand || '',
    price: Number(pData.price) || 0,
    costPrice: Number(pData.costPrice) || 0,
    unit: pData.unit || 'dona',
    image: pData.image || '',
    description: pData.description || '',
    sizes: pData.sizes || [],
    colors: pData.colors || [],
    expiryDays: Number(pData.expiryDays) || 0,
    isHidden: Boolean(pData.isHidden),
    stockByBranch: pData.stockByBranch || {},
    minStockAlert: Number(pData.minStockAlert) || 10,
    tags: pData.tags || [],
  };
  products.unshift(newProduct);
  addAuditLog('ADD_PRODUCT', 'Inventory', `Yangi mahsulot yaratildi: ${newProduct.nameUz} (SKU: ${newProduct.sku})`);
  saveCatalogCache();
  res.status(201).json(newProduct);
});

app.put('/api/products/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const index = products.findIndex((p) => p.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Mahsulot topilmadi' });
  }
  products[index] = {
    ...products[index],
    ...req.body,
    id: products[index].id,
  };
  addAuditLog('UPDATE_PRODUCT', 'Inventory', `Mahsulot tahrirlandi: ${products[index].nameUz}`);
  saveCatalogCache();
  res.json(products[index]);
});

app.post('/api/products/bulk-visibility', requireAdminAuth, (req, res) => {
  const productIds = Array.isArray(req.body?.productIds)
    ? req.body.productIds.map((id: any) => String(id))
    : [];
  const isHidden = Boolean(req.body?.isHidden);
  if (productIds.length === 0) {
    return res.status(400).json({ error: "Kamida 1 ta mahsulot tanlanishi shart." });
  }
  const targetSet = new Set(productIds);
  let updatedCount = 0;
  products.forEach((p) => {
    if (targetSet.has(p.id)) {
      p.isHidden = isHidden;
      updatedCount++;
    }
  });
  addAuditLog(
    'BULK_PRODUCT_VISIBILITY',
    'Inventory',
    `${updatedCount} ta mahsulot ${isHidden ? "vaqtincha o'chirildi" : 'qayta yoqildi'}`
  );
  saveCatalogCache();
  res.json({ success: true, updatedCount, products });
});

app.put('/api/categories/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const idx = categories.findIndex((c) => c.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Kategoriya topilmadi' });
  }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  categories[idx] = {
    ...categories[idx],
    ...(typeof body.nameUz === 'string' && body.nameUz.trim() ? { nameUz: body.nameUz.trim() } : {}),
    ...(typeof body.isHidden === 'boolean' ? { isHidden: body.isHidden } : {}),
    ...(typeof body.isTop === 'boolean' ? { isTop: body.isTop } : {}),
  };
  if (typeof body.imageUrl === 'string') {
    const img = body.imageUrl.trim();
    if (!img) {
      delete (categories[idx] as any).imageUrl;
    } else if ((/^data:image\/(png|jpe?g|webp);base64,/i.test(img) || /^https?:\/\//i.test(img)) && img.length <= 2_000_000) {
      (categories[idx] as any).imageUrl = img;
    } else {
      return res.status(400).json({ error: "Rasm formati noto'g'ri yoki juda katta (PNG/JPG/WEBP, 1.5 MB gacha)" });
    }
  }
  addAuditLog(
    'UPDATE_CATEGORY',
    'Inventory',
    `Kategoriya holati yangilandi: ${categories[idx].nameUz} (${categories[idx].isHidden ? "O'chirilgan" : 'Faol'})`
  );
  saveCatalogCache();
  res.json(categories[idx]);
});

app.post('/api/categories/bulk-visibility', requireAdminAuth, (req, res) => {
  const categoryIds = Array.isArray(req.body?.categoryIds)
    ? req.body.categoryIds.map((id: any) => String(id))
    : [];
  const isHidden = Boolean(req.body?.isHidden);
  if (categoryIds.length === 0) {
    return res.status(400).json({ error: "Kamida 1 ta kategoriya tanlanishi shart." });
  }
  const targetSet = new Set(categoryIds);
  let updatedCount = 0;
  categories.forEach((c) => {
    if (targetSet.has(c.id)) {
      c.isHidden = isHidden;
      updatedCount++;
    }
  });
  addAuditLog(
    'BULK_CATEGORY_VISIBILITY',
    'Inventory',
    `${updatedCount} ta kategoriya ${isHidden ? "vaqtincha o'chirildi" : 'qayta yoqildi'}`
  );
  saveCatalogCache();
  res.json({ success: true, updatedCount, categories });
});

app.put('/api/settings', requireAdminAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const nextSettings: SystemSettings = { ...systemSettings };

  if (body.minOrderAmountClient !== undefined && Number.isFinite(Number(body.minOrderAmountClient))) {
    nextSettings.minOrderAmountClient = Math.max(0, Number(body.minOrderAmountClient));
  }
  if (body.minOrderAmountAgent !== undefined && Number.isFinite(Number(body.minOrderAmountAgent))) {
    nextSettings.minOrderAmountAgent = Math.max(0, Number(body.minOrderAmountAgent));
  }
  if (typeof body.isGeolocationRequiredForClient === 'boolean') {
    nextSettings.isGeolocationRequiredForClient = body.isGeolocationRequiredForClient;
  }
  if (typeof body.allowCustomAgentDiscounts === 'boolean') {
    nextSettings.allowCustomAgentDiscounts = body.allowCustomAgentDiscounts;
  }
  if (typeof body.checkoutNoticeEnabled === 'boolean') {
    nextSettings.checkoutNoticeEnabled = body.checkoutNoticeEnabled;
  }
  if (typeof body.checkoutNoticeText === 'string') {
    nextSettings.checkoutNoticeText = body.checkoutNoticeText.slice(0, 2000);
  }
  if (typeof body.companyName === 'string') {
    nextSettings.companyName = body.companyName.trim().slice(0, 120) || 'Namdistribution group';
  }
  if (typeof body.companyInfoText === 'string') {
    nextSettings.companyInfoText = body.companyInfoText.trim().slice(0, 500);
  }
  if (typeof body.contactPhone === 'string') {
    nextSettings.contactPhone = body.contactPhone.trim().slice(0, 40);
  }
  if (Array.isArray(body.territories)) {
    territories = body.territories;
    nextSettings.territories = territories;
  }

  systemSettings = nextSettings;
  saveCatalogCache();
  addAuditLog('UPDATE_SETTINGS', 'Security', 'Tizim va korxona sozlamalari yangilandi');
  res.json({ ...systemSettings, territories });
});

function sanitizeBrandLogoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2_000_000) return '';
  if (trimmed.startsWith('/assets/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  return '';
}

function sanitizeBrandCategoryIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(categories.map((c) => c.id));
  return Array.from(new Set(raw.map((x) => String(x)).filter((id) => known.has(id)))).slice(0, 200);
}

// --- AI kaliti (admin) --- //
app.get('/api/ai-config', requireAdminAuth, (_req, res) => {
  res.json(getAiConfigStatus());
});

app.put('/api/ai-config', requireAdminAuth, async (req, res) => {
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim().replace(/^["']|["']$/g, '') : '';
  const model = typeof req.body?.model === 'string' ? req.body.model.trim().slice(0, 120) : '';
  if (!apiKey && !model) {
    return res.status(400).json({ error: 'AI API kalitini kiriting' });
  }
  const keyToCheck = apiKey || aiConfig.apiKey;
  if (!keyToCheck) return res.status(400).json({ error: 'AI API kalitini kiriting' });
  if (keyToCheck.length < 20 || keyToCheck.length > 400 || /\s/.test(keyToCheck)) {
    return res.status(400).json({ error: "Kalit formati noto'g'ri (bo'sh joysiz, to'liq nusxa oling)" });
  }
  try {
    const detected = await detectAiProvider(keyToCheck, model);
    aiConfig = {
      apiKey: keyToCheck,
      provider: detected.provider,
      model: detected.model,
      verifiedAt: new Date().toISOString(),
      lastError: null,
    };
    saveCatalogCache();
    addAuditLog('UPDATE_AI_KEY', 'Security', `AI kaliti ulandi: ${AI_PROVIDERS[detected.provider].label}, model ${detected.model}`);
    res.json(getAiConfigStatus());
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message || "Kalitni tekshirib bo'lmadi") });
  }
});

app.delete('/api/ai-config', requireAdminAuth, (_req, res) => {
  aiConfig = { apiKey: '', provider: null, model: '', verifiedAt: null, lastError: null };
  saveCatalogCache();
  addAuditLog('DELETE_AI_KEY', 'Security', "AI kaliti o'chirildi");
  res.json(getAiConfigStatus());
});

app.post('/api/ai-config/test', requireAdminAuth, async (_req, res) => {
  try {
    const out = await aiGenerateJson({
      system: "Siz test yordamchisisiz. O'zbek tilida qisqa javob bering.",
      prompt: 'Faqat {"reply": "AI ishlayapti"} JSON qaytaring.',
    });
    aiConfig.lastError = null;
    saveCatalogCache();
    res.json({ ok: true, reply: String(out?.reply || '').slice(0, 200), status: getAiConfigStatus() });
  } catch (err: any) {
    aiConfig.lastError = formatAiErrorMessage(err).slice(0, 300);
    saveCatalogCache();
    res.status(502).json({ ok: false, error: aiConfig.lastError, status: getAiConfigStatus() });
  }
});

app.post('/api/partner-brands', requireAdminAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const logoUrl = sanitizeBrandLogoUrl(body.logoUrl);

  if (!name) {
    return res.status(400).json({ error: 'Brend nomi kiritilishi shart' });
  }
  if (!logoUrl) {
    return res.status(400).json({ error: 'Brend logotipi (rasm fayli yoki https URL) kiritilishi shart' });
  }

  const created: PartnerBrand = {
    id: `brand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    logoUrl,
    active: body.active !== false,
    createdAt: new Date().toISOString(),
    categoryIds: sanitizeBrandCategoryIds(body.categoryIds),
  };

  partnerBrands.unshift(created);
  saveCatalogCache();
  addAuditLog('CREATE_PARTNER_BRAND', 'CRM', `Yangi hamkor brend qo'shildi: ${created.name}`);
  res.status(201).json(created);
});

app.put('/api/partner-brands/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const idx = partnerBrands.findIndex((b) => b.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Brend topilmadi' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const current = partnerBrands[idx];
  const nextName = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : current.name;
  if (!nextName) return res.status(400).json({ error: 'Brend nomi bo\'sh bo\'lishi mumkin emas' });

  let nextLogo = current.logoUrl;
  if (body.logoUrl !== undefined) {
    const sanitized = sanitizeBrandLogoUrl(body.logoUrl);
    if (!sanitized) return res.status(400).json({ error: 'Noto\'g\'ri logotip manzili' });
    nextLogo = sanitized;
  }

  partnerBrands[idx] = {
    ...current,
    name: nextName,
    logoUrl: nextLogo,
    active: typeof body.active === 'boolean' ? body.active : current.active,
    categoryIds: body.categoryIds !== undefined ? sanitizeBrandCategoryIds(body.categoryIds) : current.categoryIds || [],
  };

  saveCatalogCache();
  addAuditLog('UPDATE_PARTNER_BRAND', 'CRM', `Hamkor brend yangilandi: ${partnerBrands[idx].name}`);
  res.json(partnerBrands[idx]);
});

app.delete('/api/partner-brands/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const target = partnerBrands.find((b) => b.id === id);
  if (!target) return res.status(404).json({ error: 'Brend topilmadi' });
  partnerBrands = partnerBrands.filter((b) => b.id !== id);
  saveCatalogCache();
  addAuditLog('DELETE_PARTNER_BRAND', 'CRM', `Hamkor brend o'chirildi: ${target.name}`);
  res.json({ success: true });
});

app.get('/api/price-types', requireAdminAuth, (_req, res) => {
  res.json(priceTypes);
});

app.post('/api/price-types', requireAdminAuth, (req, res) => {
  const pt = req.body || {};
  const newPt: PriceType = {
    id: `pt_${Date.now()}`,
    nameUz: pt.nameUz || 'Yangi narx turi',
    code: pt.code || `price_${Date.now()}`,
    defaultMarkupPercent: Number(pt.defaultMarkupPercent) || 0,
    isDefaultClientPrice: Boolean(pt.isDefaultClientPrice),
    description: pt.description || '',
  };
  if (newPt.isDefaultClientPrice) {
    priceTypes.forEach((p) => (p.isDefaultClientPrice = false));
  }
  priceTypes.push(newPt);
  addAuditLog('CREATE_PRICE_TYPE', 'Inventory', `Yangi narx turi yaratildi: ${newPt.nameUz}`);
  saveCatalogCache();
  res.status(201).json(newPt);
});

app.put('/api/price-types/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const idx = priceTypes.findIndex((p) => p.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Topilmadi' });
  const candidate = { ...priceTypes[idx], ...req.body, id };
  if (req.body.isDefaultClientPrice && isPurchasePriceType(candidate)) {
    return res.status(400).json({
      error: "Kirim (prixod) narxini mijoz uchun asosiy sotuv narxi qilib belgilab bo'lmaydi.",
    });
  }
  priceTypes[idx] = candidate;
  if (req.body.isDefaultClientPrice) {
    priceTypes.forEach((p) => {
      if (p.id !== id) p.isDefaultClientPrice = false;
    });
  }
  saveCatalogCache();
  res.json(priceTypes[idx]);
});

app.post('/api/prices/apply-markup', requireAdminAuth, (req, res) => {
  const { priceCode, categoryId, markupPercent } = req.body;
  if (!priceCode || markupPercent === undefined) {
    return res.status(400).json({ error: 'priceCode and markupPercent required' });
  }

  let count = 0;
  const mPercent = Number(markupPercent);
  products.forEach((p) => {
    if (!categoryId || categoryId === 'all' || p.categoryId === categoryId) {
      if (!p.prices) p.prices = {};
      const baseCost = p.costPrice || p.price;
      const calculatedPrice = Math.round(baseCost * (1 + mPercent / 100));
      p.prices[priceCode] = calculatedPrice;

      const matchedPt = priceTypes.find((pt) => pt.code === priceCode);
      if (matchedPt?.isDefaultClientPrice) {
        p.price = calculatedPrice;
      }
      count++;
    }
  });

  addAuditLog('APPLY_MARKUP', 'Inventory', `Narx ustamasi qo'llandi: ${priceCode} +${mPercent}% (${count} ta)`);
  saveCatalogCache();
  res.json({ success: true, updatedCount: count, products });
});

app.put('/api/products/:id/prices', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { prices } = req.body;
  const prod = products.find((p) => p.id === id);
  if (!prod) return res.status(404).json({ error: 'Mahsulot topilmadi' });

  prod.prices = { ...prod.prices, ...prices };
  const defaultClientPt = priceTypes.find((pt) => pt.isDefaultClientPrice);
  if (defaultClientPt && prices[defaultClientPt.code] !== undefined) {
    prod.price = Number(prices[defaultClientPt.code]);
  }
  addAuditLog('UPDATE_PRODUCT_PRICES', 'Inventory', `${prod.nameUz} narxlari tahrirlandi`);
  saveCatalogCache();
  res.json(prod);
});

app.put('/api/orders/:id/status', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const order = orders.find((o) => o.id === id);
  if (!order) return res.status(404).json({ error: 'Buyurtma topilmadi' });

  order.orderStatus = status;
  order.updatedAt = new Date().toISOString();

  if (status === 'delivered' && order.courierId) {
    const cour = couriers.find((c) => c.id === order.courierId);
    if (cour) {
      cour.status = 'available';
      cour.totalDelivered += 1;
    }
    order.paymentStatus = 'paid';
  }

  addAuditLog('ORDER_STATUS_UPDATE', 'Orders', `Buyurtma #${order.orderNumber} holati o'zgardi: ${status}`);
  saveCatalogCache();
  res.json(order);
});

// --- B2B CLIENTS --- //
app.get('/api/clients', requireAdminAuth, (_req, res) => {
  res.json(clients);
});

app.post('/api/clients', requireAdminAuth, (req, res) => {
  const c = req.body || {};
  if (!c.companyName) return res.status(400).json({ error: 'Do‘kon nomi kiritilishi shart.' });
  const newClient: Client = {
    id: `cli_${Date.now()}`,
    companyName: String(c.companyName),
    inn: String(c.inn || ''),
    contactName: String(c.contactName || ''),
    phone: String(c.phone || ''),
    address: String(c.address || ''),
    assignedAgentName: String(c.assignedAgentName || ''),
    creditLimit: Number(c.creditLimit) || 0,
    currentDebt: Number(c.currentDebt) || 0,
    status: c.status || 'active',
    territoryId: c.territoryId || undefined,
    territoryName: c.territoryName || undefined,
  };
  clients.unshift(newClient);
  addAuditLog('CREATE_CLIENT', 'CRM', `Yangi mijoz kiritildi: ${newClient.companyName}`);
  saveCatalogCache();
  res.status(201).json(newClient);
});

app.delete('/api/clients/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  clients = clients.filter((c) => c.id !== id);
  addAuditLog('DELETE_CLIENT', 'CRM', `Mijoz o'chirildi: ${id}`);
  saveCatalogCache();
  res.json({ success: true });
});

app.delete('/api/clients', requireAdminAuth, (_req, res) => {
  clients = [];
  addAuditLog('CLEAR_CLIENTS', 'CRM', `Barcha mijozlar o'chirildi`);
  saveCatalogCache();
  res.json({ success: true });
});

// --- TERRITORIES --- //
app.post('/api/territories', requireAdminAuth, (req, res) => {
  const { name, code, description } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Teritoriya nomi kiritilmadi' });
  const newTerritory: Territory = {
    id: `ter_${Date.now()}`,
    name,
    code: code || name.substring(0, 3).toUpperCase(),
    description: description || '',
    active: true,
  };
  territories.push(newTerritory);
  systemSettings.territories = territories;
  addAuditLog('CREATE_TERRITORY', 'Branches', `Yangi teritoriya qo'shildi: ${newTerritory.name}`);
  saveCatalogCache();
  res.status(201).json(newTerritory);
});

app.put('/api/territories/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const idx = territories.findIndex((t) => t.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Teritoriya topilmadi' });
  territories[idx] = { ...territories[idx], ...req.body, id };
  systemSettings.territories = territories;
  addAuditLog('UPDATE_TERRITORY', 'Branches', `Teritoriya tahrirlandi: ${territories[idx].name}`);
  saveCatalogCache();
  res.json(territories[idx]);
});

app.delete('/api/territories/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  territories = territories.filter((t) => t.id !== id);
  systemSettings.territories = territories;
  addAuditLog('DELETE_TERRITORY', 'Branches', `Teritoriya o'chirildi: ${id}`);
  saveCatalogCache();
  res.json({ success: true });
});

app.post('/api/admin/reset-database-except-products', requireAdminAuth, (_req, res) => {
  orders = [];
  clients = [];
  payments = [];
  auditLogs = [];
  posReceipts = [];
  inventoryMovements = [];
  promotions = [];
  addAuditLog('RESET_DATABASE', 'Security', "Mahsulotlardan tashqari buyurtma, mijoz va to'lovlar tozalandi");
  saveCatalogCache();
  res.json({
    success: true,
    message: "Mahsulotlar saqlangan holda barcha buyurtmalar, mijozlar va to'lovlar tozalandi.",
    remainingProductsCount: products.length,
  });
});

// --- STAFF --- //
app.get('/api/staff', requireAdminAuth, (_req, res) => {
  res.json(staffMembers.map(sanitizeStaff));
});

app.post('/api/staff', requireAdminAuth, (req, res) => {
  const s = req.body || {};
  const newStaff: StaffMember = {
    id: `st_${Date.now()}`,
    name: s.name || 'Xodim',
    role: s.role || 'sales_agent',
    phone: s.phone || '',
    email: s.email || '',
    login: s.login,
    branchName: s.branchName || '',
    status: s.status || 'active',
    joinedDate: new Date().toISOString().split('T')[0],
    permissions: s.permissions,
  };
  if (s.password && String(s.password).trim() !== '') {
    staffPasswordHashes.set(newStaff.id, hashPassword(String(s.password).trim()));
  }
  staffMembers.unshift(newStaff);
  addAuditLog('CREATE_STAFF', 'Security', `Xodim yaratildi: ${newStaff.name} (${newStaff.role})`);
  res.status(201).json(sanitizeStaff(newStaff));
});

app.put('/api/staff/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const idx = staffMembers.findIndex((st) => st.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Xodim topilmadi' });

  const { password: newPass, ...rest } = req.body || {};
  const updated: StaffMember = {
    ...staffMembers[idx],
    ...rest,
    id: staffMembers[idx].id,
  };
  if (newPass && String(newPass).trim() !== '') {
    staffPasswordHashes.set(updated.id, hashPassword(String(newPass).trim()));
  }
  staffMembers[idx] = updated;
  addAuditLog('UPDATE_STAFF', 'Security', `Xodim tahrirlandi: ${updated.name}`);
  res.json(sanitizeStaff(updated));
});

app.delete('/api/staff/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  if (id === 'st_admin_1') {
    return res.status(400).json({ error: 'Asosiy administratorni o‘chirish mumkin emas.' });
  }
  staffMembers = staffMembers.filter((s) => s.id !== id);
  staffPasswordHashes.delete(id);
  addAuditLog('DELETE_STAFF', 'Security', `Xodim o'chirildi: ${id}`);
  res.json({ success: true });
});

// --- PAYMENTS & AKT SVERKA --- //
app.get('/api/payments', requireAdminAuth, (req, res) => {
  const { startDate, endDate } = req.query;
  let result = [...payments];
  if (startDate && typeof startDate === 'string') result = result.filter((p) => p.date >= startDate);
  if (endDate && typeof endDate === 'string') result = result.filter((p) => p.date <= endDate + 'T23:59:59.999Z');
  res.json(result);
});

app.post('/api/payments', requireAdminAuth, (req, res) => {
  const p = req.body || {};
  const newPayment: PaymentRecord = {
    id: `pay_${Date.now()}`,
    paymentNumber: `PAY-${Date.now().toString().slice(-6)}`,
    clientId: p.clientId || '',
    clientName: p.clientName || '',
    amount: Number(p.amount) || 0,
    paymentMethod: p.paymentMethod || 'bank_transfer',
    referenceNo: p.referenceNo || `REF-${Date.now().toString().slice(-5)}`,
    notes: p.notes || '',
    date: new Date().toISOString(),
    createdByName: p.createdByName || 'Admin',
  };
  const client = clients.find((c) => c.id === newPayment.clientId);
  if (client) {
    client.currentDebt = Math.max(0, client.currentDebt - newPayment.amount);
  }
  payments.unshift(newPayment);
  addAuditLog('ADD_PAYMENT', 'CRM', `To'lov qabul qilindi: ${newPayment.amount.toLocaleString()} UZS (${newPayment.clientName})`);
  saveCatalogCache();
  res.status(201).json(newPayment);
});

app.get('/api/akt-sverka', requireAdminAuth, (req, res) => {
  const { clientId, startDate, endDate } = req.query;
  const now = new Date();
  const start = (startDate as string) || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const end = (endDate as string) || now.toISOString().split('T')[0];

  const client = clients.find((c) => c.id === clientId) || clients[0];
  if (!client) {
    return res.json({
      client: null,
      startDate: start,
      endDate: end,
      openingBalance: 0,
      closingBalance: 0,
      totalDebit: 0,
      totalCredit: 0,
      entries: [],
    });
  }

  const clientOrders = orders.filter((o) => {
    const isClient =
      o.customerId === client.id || o.customerName === client.companyName || o.customerName === client.contactName;
    const dateStr = o.createdAt.split('T')[0];
    return isClient && dateStr >= start && dateStr <= end;
  });

  const clientPayments = payments.filter((p) => {
    const dateStr = p.date.split('T')[0];
    return p.clientId === client.id && dateStr >= start && dateStr <= end;
  });

  const entries: AktSverkaEntry[] = [];
  clientOrders.forEach((ord) => {
    entries.push({
      id: ord.id,
      date: ord.createdAt.split('T')[0],
      documentNo: ord.orderNumber,
      type: 'shipment',
      description: `Nakladnoy #${ord.orderNumber}`,
      debit: ord.finalTotal,
      credit: 0,
      runningBalance: 0,
    });
  });
  clientPayments.forEach((pay) => {
    entries.push({
      id: pay.id,
      date: pay.date.split('T')[0],
      documentNo: pay.paymentNumber,
      type: 'payment',
      description: `To'lov (${pay.paymentMethod})`,
      debit: 0,
      credit: pay.amount,
      runningBalance: 0,
    });
  });

  entries.sort((a, b) => a.date.localeCompare(b.date));
  let currentBal = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  entries.forEach((e) => {
    totalDebit += e.debit;
    totalCredit += e.credit;
    currentBal += e.debit - e.credit;
    e.runningBalance = currentBal;
  });

  res.json({
    client,
    startDate: start,
    endDate: end,
    openingBalance: 0,
    closingBalance: currentBal,
    totalDebit,
    totalCredit,
    entries,
  });
});

app.post('/api/promotions', requireAdminAuth, (req, res) => {
  const p = req.body || {};
  const newPromo: Promotion = {
    id: `prm_${Date.now()}`,
    title: p.title || 'Aksiya',
    code: p.code || `PROMO${Date.now().toString().slice(-4)}`,
    discountType: p.discountType || 'percent',
    discountValue: Number(p.discountValue) || 0,
    minOrderAmount: Number(p.minOrderAmount) || 0,
    startDate: p.startDate || new Date().toISOString().split('T')[0],
    endDate: p.endDate || new Date().toISOString().split('T')[0],
    active: true,
  };
  promotions.unshift(newPromo);
  addAuditLog('CREATE_PROMO', 'CRM', `Aksiya yaratildi: ${newPromo.title} (${newPromo.code})`);
  saveCatalogCache();
  res.status(201).json(newPromo);
});

app.post('/api/pos/checkout', requireAdminAuth, (req, res) => {
  const { branchId, cashierName, items, paymentMethod, cashReceived } = req.body || {};
  const itemList = Array.isArray(items) ? items : [];
  const subtotal = itemList.reduce((acc: number, it: any) => acc + (Number(it.totalPrice) || 0), 0);
  const receipt: POSReceipt = {
    id: `receipt_${Date.now()}`,
    receiptNumber: `POS-${Date.now().toString().slice(-6)}`,
    branchId: branchId || branches[0]?.id || '',
    cashierName: cashierName || 'Kassa',
    items: itemList,
    subtotal,
    discount: 0,
    total: subtotal,
    paymentMethod: paymentMethod || 'cash',
    cashReceived,
    changeGiven: cashReceived ? Math.max(0, cashReceived - subtotal) : 0,
    timestamp: new Date().toISOString(),
  };

  itemList.forEach((item: any) => {
    const prod = products.find((p) => p.id === item.productId || p.barcode === item.barcode);
    if (prod && prod.stockByBranch[receipt.branchId] !== undefined) {
      prod.stockByBranch[receipt.branchId] = Math.max(0, prod.stockByBranch[receipt.branchId] - (Number(item.quantity) || 0));
    }
  });

  posReceipts.unshift(receipt);
  addAuditLog('POS_TRANSACTION', 'POS', `Chek #${receipt.receiptNumber}: ${subtotal.toLocaleString()} UZS`);
  saveCatalogCache();
  res.status(201).json(receipt);
});

app.get('/api/couriers', requireAdminAuth, (_req, res) => {
  res.json(couriers);
});

// --- ANALYTICS, AUDIT & BACKUP --- //
app.get('/api/analytics/dashboard', requireAdminAuth, (req, res) => {
  const { startDate, endDate, branchId } = req.query;

  let filteredOrders = [...orders];
  if (startDate && typeof startDate === 'string') {
    filteredOrders = filteredOrders.filter((o) => (o.createdAt ? o.createdAt.split('T')[0] : '') >= startDate);
  }
  if (endDate && typeof endDate === 'string') {
    filteredOrders = filteredOrders.filter((o) => (o.createdAt ? o.createdAt.split('T')[0] : '') <= endDate);
  }
  if (branchId && branchId !== 'all') {
    filteredOrders = filteredOrders.filter((o) => o.branchId === branchId);
  }

  const totalRevenue = filteredOrders.reduce((acc, o) => acc + (o.finalTotal || 0), 0);

  let totalProfit = 0;
  filteredOrders.forEach((o) => {
    (o.items || []).forEach((item) => {
      const p = products.find((prod) => prod.id === item.productId);
      const cost = p?.costPrice || 0;
      totalProfit += cost > 0 ? (item.unitPrice - cost) * item.quantity : 0;
    });
  });

  const totalOrdersCount = filteredOrders.length;
  const avgOrderValue = totalOrdersCount > 0 ? Math.round(totalRevenue / totalOrdersCount) : 0;
  const totalClientDebt = clients.reduce((acc, c) => acc + (c.currentDebt || 0), 0);
  const totalPaymentsReceived = payments.reduce((acc, p) => acc + (p.amount || 0), 0);

  const branchStats = branches.map((b) => {
    const bOrders = filteredOrders.filter((o) => o.branchId === b.id);
    const rev = bOrders.reduce((acc, o) => acc + o.finalTotal, 0);
    let bProfit = 0;
    bOrders.forEach((o) => {
      (o.items || []).forEach((item) => {
        const p = products.find((prod) => prod.id === item.productId);
        const cost = p?.costPrice || 0;
        bProfit += cost > 0 ? (item.unitPrice - cost) * item.quantity : 0;
      });
    });
    return {
      branchId: b.id,
      branchName: b.name,
      revenue: rev,
      profit: bProfit,
      ordersCount: bOrders.length,
      debt: Math.round(totalClientDebt / (branches.length || 1)),
    };
  });

  const categorySalesMap: Record<string, { name: string; value: number; revenue: number; color: string }> = {};
  const colors = ['#0284c7', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#64748b'];
  let colorIdx = 0;

  filteredOrders.forEach((o) => {
    (o.items || []).forEach((item) => {
      const p = products.find((prod) => prod.id === item.productId);
      const cat = categories.find((c) => c.id === p?.categoryId);
      const catName = cat?.nameUz || 'Boshqa';
      if (!categorySalesMap[catName]) {
        categorySalesMap[catName] = {
          name: catName,
          value: 0,
          revenue: 0,
          color: colors[colorIdx % colors.length],
        };
        colorIdx++;
      }
      categorySalesMap[catName].revenue += item.totalPrice;
    });
  });

  const catValues = Object.values(categorySalesMap);
  const totalCatRevenue = catValues.reduce((acc, c) => acc + c.revenue, 0);
  catValues.forEach((c) => {
    c.value = totalCatRevenue > 0 ? Math.round((c.revenue / totalCatRevenue) * 100) : 0;
  });

  const salesByDateMap: Record<string, { time: string; revenue: number; profit: number; orders: number }> = {};
  filteredOrders.forEach((o) => {
    const dateKey = o.createdAt ? o.createdAt.split('T')[0] : new Date().toISOString().split('T')[0];
    const parts = dateKey.split('-');
    const displayTime = parts.length === 3 ? `${parts[2]}.${parts[1]}` : dateKey;
    if (!salesByDateMap[dateKey]) {
      salesByDateMap[dateKey] = { time: displayTime, revenue: 0, profit: 0, orders: 0 };
    }
    salesByDateMap[dateKey].revenue += o.finalTotal;
    salesByDateMap[dateKey].orders += 1;
    (o.items || []).forEach((item) => {
      const p = products.find((prod) => prod.id === item.productId);
      const cost = p?.costPrice || 0;
      salesByDateMap[dateKey].profit += cost > 0 ? (item.unitPrice - cost) * item.quantity : 0;
    });
  });

  const salesTrend = Object.values(salesByDateMap).sort((a, b) => a.time.localeCompare(b.time));

  const productSalesMap: Record<string, { id: string; name: string; soldQty: number; revenue: number; profit: number }> = {};
  filteredOrders.forEach((o) => {
    (o.items || []).forEach((item) => {
      if (!productSalesMap[item.productId]) {
        productSalesMap[item.productId] = {
          id: item.productId,
          name: item.productName,
          soldQty: 0,
          revenue: 0,
          profit: 0,
        };
      }
      const p = products.find((prod) => prod.id === item.productId);
      const cost = p?.costPrice || 0;
      productSalesMap[item.productId].soldQty += item.quantity;
      productSalesMap[item.productId].revenue += item.totalPrice;
      productSalesMap[item.productId].profit += cost > 0 ? (item.unitPrice - cost) * item.quantity : 0;
    });
  });

  const topProducts = Object.values(productSalesMap).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

  res.json({
    totalRevenue,
    totalProfit,
    totalOrdersCount,
    avgOrderValue,
    totalClientDebt,
    totalPaymentsReceived,
    branchStats,
    topProducts,
    categoryBreakdown: catValues,
    salesTrend,
    activeCouriersCount: couriers.filter((c) => c.status === 'delivering').length,
    totalProductsCount: products.length,
    lowStockAlertsCount: products.filter(
      (p) => Object.values(p.stockByBranch || {}).reduce((a, b) => a + b, 0) <= p.minStockAlert
    ).length,
  });
});

app.get('/api/audit-logs', requireAdminAuth, (_req, res) => {
  res.json(auditLogs);
});

app.get('/api/backup/download', requireAdminAuth, (_req, res) => {
  const backupData = {
    timestamp: new Date().toISOString(),
    version: '4.0.0-NDGROUP',
    branches,
    categories,
    products,
    priceTypes,
    orders,
    clients,
    territories,
    auditLogs,
  };
  addAuditLog('SYSTEM_BACKUP', 'Security', 'Backup JSON yuklab olindi');
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="ndgroup_backup_${Date.now()}.json"`);
  res.send(JSON.stringify(backupData, null, 2));
});

// =========================================================================
// ADMIN AI ENDPOINTS (Honest error reporting — no fabricated fallback campaigns/forecasts)
// =========================================================================

app.post('/api/admin/ai-assistant', requireAdminAuth, async (req, res) => {
  const { prompt } = req.body || {};
  if (!prompt) return res.status(400).json({ error: 'Prompt kiritilmadi' });

  try {
    const systemInstruction = `
Siz Namdistribution group (NDGROUP) savdo va distributsiya tizimining Admin AI yordamchisisiz.
Real tizim ko'rsatkichlari:
- Mahsulotlar soni: ${products.length}
- Kategoriyalar soni: ${categories.length}
- Mijoz do'konlar soni: ${clients.length}
- Buyurtmalar soni: ${orders.length}
- SalesDoctor holati: ${salesDocState.connected ? `Ulangan (${salesDocState.baseUrl})` : 'Ulanmagan'}
Faqat real ma'lumotlarga tayaning, yolg'on ma'lumot qo'shmang.`;

    const text = await aiGenerateText({
      system: systemInstruction,
      prompt: String(prompt),
    });

    if (aiConfig.lastError) {
      aiConfig.lastError = null;
    }

    res.json({ text: text || 'Tahlil yakunlandi.' });
  } catch (err: any) {
    const friendly = formatAiErrorMessage(err);
    if (aiConfig.apiKey) {
      aiConfig.lastError = friendly.slice(0, 300);
    }
    res.status(502).json({
      error: "AI xizmatiga ulanib bo'lmadi",
      text: `Xatolik: ${friendly}`,
    });
  }
});

app.post('/api/ai/ocr', requireAdminAuth, async (req, res) => {
  const { imageBase64 } = req.body || {};
  if (!imageBase64) return res.status(400).json({ error: "Rasm ma'lumoti yuborilmadi" });

  try {
    const rawStr = String(imageBase64);
    const mimeMatch = rawStr.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const base64Data = rawStr.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const ocrPrompt = `Ushbu mahsulot yoki shtrix-kod rasmini tahlil qiling va FAQAT JSON qaytaring:
            { "detectedName": "", "barcode": "", "confidence": 0.0, "suggestedPrice": 0 }`;

    let parsed: any = {};
    if (aiConfig.apiKey && aiConfig.provider && aiConfig.provider !== 'gemini') {
      const p = AI_PROVIDERS[aiConfig.provider];
      if (p.kind === 'anthropic') {
        const resApi = await fetchWithTimeout(p.baseUrl + '/messages', {
          method: 'POST',
          headers: { ...aiAuthHeaders(aiConfig.provider, aiConfig.apiKey), 'content-type': 'application/json' },
          body: JSON.stringify({
            model: aiConfig.model,
            max_tokens: 800,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64Data } },
                  { type: 'text', text: ocrPrompt },
                ],
              },
            ],
          }),
        });
        if (!resApi.ok) {
          const err: any = new Error(p.label + ' ' + resApi.status + ': ' + (await resApi.text()).slice(0, 300));
          err.status = resApi.status;
          throw err;
        }
        const data: any = await resApi.json();
        parsed = extractJsonObject((data.content || []).map((c: any) => c.text || '').join(''));
      } else {
        const resApi = await fetchWithTimeout(p.baseUrl + '/chat/completions', {
          method: 'POST',
          headers: { ...aiAuthHeaders(aiConfig.provider, aiConfig.apiKey), 'content-type': 'application/json' },
          body: JSON.stringify({
            model: aiConfig.model,
            temperature: 0.2,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: ocrPrompt },
                  { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Data}` } },
                ],
              },
            ],
          }),
        });
        if (!resApi.ok) {
          const err: any = new Error(p.label + ' ' + resApi.status + ': ' + (await resApi.text()).slice(0, 300));
          err.status = resApi.status;
          throw err;
        }
        const data: any = await resApi.json();
        parsed = extractJsonObject(data.choices?.[0]?.message?.content || '{}');
      }
    } else {
      const useAdminGemini = aiConfig.provider === 'gemini' && aiConfig.apiKey;
      const ai = useAdminGemini ? getGeminiClient(aiConfig.apiKey) : getGeminiClient();
      const model = useAdminGemini ? aiConfig.model || 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
      const response = await generateContentWithRetry(ai, {
        model,
        contents: {
          parts: [
            { inlineData: { mimeType, data: base64Data } },
            { text: ocrPrompt },
          ],
        },
        config: { responseMimeType: 'application/json' },
      });
      parsed = extractJsonObject(response.text || '{}');
    }

    addAuditLog('AI_OCR_SCAN', 'AI', `OCR skan: ${parsed.detectedName || 'Noma‘lum'}`);
    res.json(parsed);
  } catch (err: any) {
    res.status(502).json({ error: formatAiErrorMessage(err) });
  }
});

app.post('/api/ai/sales-forecast', requireAdminAuth, async (_req, res) => {
  if (products.length === 0) {
    return res.json({
      forecast: [],
      overallAiSummary: "Katalog bo'sh. Avval SalesDoctor orqali mahsulotlarni yuklang.",
    });
  }

  try {
    const prompt = `
    Namdistribution group (NDGROUP) real ombor qoldiqlari:
    ${JSON.stringify(
      products.slice(0, 100).map((p) => ({
        id: p.id,
        name: p.nameUz,
        totalStock: Object.values(p.stockByBranch).reduce((a, b) => a + b, 0),
        price: p.price,
        costPrice: p.costPrice,
        minAlert: p.minStockAlert,
      }))
    )}
    JSON formatda 7 kunlik talab prognozini qaytaring: { "forecast": [...], "overallAiSummary": "" }`;

    const parsed = await aiGenerateJson({
      system: "Siz NDGROUP ombor va savdo tahlilchisisiz. Faqat berilgan real ma'lumotlar asosida qisqa va aniq 7 kunlik talab prognozini JSON formatda bering.",
      prompt,
    });

    res.json(parsed);
  } catch (err: any) {
    const friendly = formatAiErrorMessage(err);
    res.status(502).json({
      error: friendly,
      forecast: [],
      overallAiSummary: friendly,
    });
  }
});

app.post('/api/ai/marketing-campaign', requireAdminAuth, async (req, res) => {
  const { topic, channel, targetAudience } = req.body || {};
  try {
    const prompt = `
    Namdistribution group (NDGROUP) kompaniyasi uchun mijozlarga xabar tayyorlang:
    Mavzu: ${topic || 'Yangi yetkazib berish'}
    Kanal: ${channel || 'telegram'}
    Auditoriya: ${targetAudience || 'Hamkor do‘konlar'}
    JSON: { "title": "", "content": "", "suggestedDiscount": "", "callToAction": "" }`;

    const parsed = await aiGenerateJson({
      system: "Siz NDGROUP marketing mutaxassisisiz. O'zbek tilida jozibali va ishonchli marketing matnini JSON formatda qaytaring.",
      prompt,
    });

    res.json(parsed);
  } catch (err: any) {
    res.status(502).json({
      error: formatAiErrorMessage(err),
    });
  }
});

// =========================================================================
// SALESDOCTOR API V2 ENDPOINTS (Protected by requireAdminAuth)
// =========================================================================

app.get('/api/salesdoc/config', requireAdminAuth, (_req, res) => {
  res.json(getSafeSalesDocStatus());
});

app.post('/api/salesdoc/connect', requireAdminAuth, async (req, res) => {
  const { baseUrl, login, password, filialId, priceTypeId, warehouseId } = req.body || {};
  try {
    const validatedUrl = validateSalesDocBaseUrl(String(baseUrl || salesDocState.baseUrl));
    const trimmedLogin = String(login ?? salesDocState.login).trim();
    const finalPassword =
      password && String(password).trim() !== '' ? String(password).trim() : salesDocState.password;

    if (!trimmedLogin || !finalPassword) {
      return res.status(400).json({ success: false, error: 'SalesDoctor login va paroli kiritilishi shart.' });
    }

    const authRes = await salesDocLogin(validatedUrl, trimmedLogin, finalPassword);

    salesDocState.baseUrl = validatedUrl;
    salesDocState.login = trimmedLogin;
    salesDocState.password = finalPassword;
    salesDocState.userId = authRes.userId;
    salesDocState.token = authRes.token;
    salesDocState.connected = true;
    salesDocState.lastSyncError = null;
    if (filialId !== undefined) salesDocState.filialId = String(filialId || '').trim();
    if (priceTypeId !== undefined) salesDocState.priceTypeId = String(priceTypeId || '').trim();
    if (warehouseId !== undefined) salesDocState.warehouseId = String(warehouseId || '').trim();

    // Fetch Filials, PriceTypes, Warehouses immediately
    let filials: any[] = [];
    try {
      const fJson = await salesDocCall('getFilials');
      filials = Array.isArray(fJson?.result?.filials) ? fJson.result.filials : [];
    } catch {
      filials = [];
    }
    salesDocState.filials = filials.map((f: any) => ({
      name: f.name || `Filial #${f.filial_id}`,
      domain: f.domain || '',
      prefix: f.prefix || '',
      filial_id: String(f.filial_id || ''),
    }));
    const matchedFilial = salesDocState.filials.find((f) => f.filial_id === salesDocState.filialId);
    salesDocState.filialName = matchedFilial?.name || '';

    try {
      const sdPriceTypes = await salesDocPaginatedFetch('getPriceType', 'priceType');
      const activePt = sdPriceTypes.filter((pt: any) => pt.active !== 'N');
      salesDocState.availablePriceTypes = activePt.map((pt: any) => ({
        SD_id: String(pt.SD_id),
        CS_id: pt.CS_id ? String(pt.CS_id) : undefined,
        name: pt.name || `Narx #${pt.SD_id}`,
        type: pt.type,
        active: pt.active,
      }));
      const pref = pickPreferredSalePriceType(activePt, salesDocState.priceTypeId);
      if (pref) {
        salesDocState.priceTypeId = String(pref.SD_id);
        salesDocState.priceTypeName = pref.name || '';
      } else {
        salesDocState.priceTypeId = '';
        salesDocState.priceTypeName = '';
      }
    } catch {
      salesDocState.availablePriceTypes = [];
    }

    try {
      const sdWarehouses = await salesDocPaginatedFetch('getWarehouse', 'warehouse');
      const activeWh = sdWarehouses.filter((w: any) => w.active !== 'N');
      salesDocState.availableWarehouses = activeWh.map((w: any) => ({
        SD_id: String(w.SD_id),
        CS_id: w.CS_id ? String(w.CS_id) : undefined,
        name: w.name || `Ombor #${w.SD_id}`,
        active: w.active,
      }));
      if (!salesDocState.warehouseId && activeWh.length > 0) {
        salesDocState.warehouseId = String(activeWh[0].SD_id);
        salesDocState.warehouseName = activeWh[0].name || '';
      }
    } catch {
      salesDocState.availableWarehouses = [];
    }

    addAuditLog('SALESDOC_CONNECT', 'SalesDoctor', `SalesDoctor API v2 ga ulandi: ${validatedUrl} (${trimmedLogin})`);

    // Automatically synchronize catalog, prices & stock right after connecting
    let syncWarning: string | undefined;
    try {
      const syncStatus = await runFullSalesDocSync();
      if (syncStatus.lastSyncError) {
        syncWarning = syncStatus.lastSyncError;
      }
    } catch (syncErr: any) {
      syncWarning = syncErr?.message || 'Katalog sinxronizatsiyasida ogohlantirish';
    }

    res.json({
      success: true,
      syncWarning,
      config: getSafeSalesDocStatus(),
    });
  } catch (err: any) {
    salesDocState.connected = false;
    salesDocState.lastSyncError = err?.message || 'Ulanish xatosi';
    res.status(400).json({ success: false, error: salesDocState.lastSyncError, config: getSafeSalesDocStatus() });
  }
});

app.post('/api/salesdoc/sync', requireAdminAuth, async (req, res) => {
  try {
    const { filialId, priceTypeId, warehouseId } = req.body || {};
    if (filialId !== undefined) {
      salesDocState.filialId = String(filialId || '').trim();
      salesDocState.filialName =
        salesDocState.filials.find((f) => f.filial_id === salesDocState.filialId)?.name || '';
    }
    if (priceTypeId !== undefined) {
      const reqPtId = String(priceTypeId || '').trim();
      const matchedPt = salesDocState.availablePriceTypes.find((pt) => String(pt.SD_id) === reqPtId);
      if (matchedPt && isPurchasePriceType(matchedPt)) {
        const pref = pickPreferredSalePriceType(salesDocState.availablePriceTypes);
        salesDocState.priceTypeId = pref ? String(pref.SD_id) : '';
      } else {
        salesDocState.priceTypeId = reqPtId;
      }
    }
    if (warehouseId !== undefined) {
      salesDocState.warehouseId = String(warehouseId || '').trim();
      salesDocState.warehouseName =
        salesDocState.availableWarehouses.find((w) => w.SD_id === salesDocState.warehouseId)?.name || '';
    }

    const status = await runFullSalesDocSync();
    res.json({
      success: true,
      ...(status.lastSyncError ? { syncWarning: status.lastSyncError } : {}),
      config: status,
    });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err?.message || 'SalesDoctor sinxronizatsiyasi bajarilmadi.',
      config: getSafeSalesDocStatus(),
    });
  }
});

app.post('/api/salesdoc/sync-photos', requireAdminAuth, async (_req, res) => {
  try {
    salesDocState.workingPhotoStrategy = null;
    const stats = await prefetchSalesDocPhotos(products, { forceRetryMissing: true });
    saveCatalogCache();
    res.json({
      success: true,
      stats,
      config: getSafeSalesDocStatus(),
    });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err?.message || "SalesDoctor rasmlarini yuklashda xatolik.",
      config: getSafeSalesDocStatus(),
    });
  }
});

app.post('/api/salesdoc/sync-discounts', requireAdminAuth, async (_req, res) => {
  try {
    const result = await syncSalesDocDiscounts();
    saveCatalogCache();
    res.json({
      success: true,
      count: result.syncedCount,
      bonusesCount: result.bonusesCount,
      note: result.note,
      rules: qtyDiscountRules,
      config: getSafeSalesDocStatus(),
    });
  } catch (err: any) {
    const isNotConfigured = /kiritilmagan/i.test(String(err?.message || ''));
    res.status(isNotConfigured ? 400 : 502).json({
      success: false,
      error: err?.message || "SalesDoctor chegirmalarini yuklashda xatolik.",
      config: getSafeSalesDocStatus(),
    });
  }
});

// =========================================================================
// MULTI-ADMIN TELEGRAM BOT ENDPOINTS & POLLING ENGINE
// =========================================================================

async function fetchBotMe(token: string) {
  if (!token) return null;
  try {
    const testRes = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    if (testRes.ok) {
      const data: any = await testRes.json();
      return data.result || null;
    }
  } catch {
    // ignore
  }
  return null;
}

function buildTelegramConfigPayload(req?: express.Request) {
  const reqHost = req ? req.get('x-forwarded-host') || req.get('host') : '';
  const reqProto = req ? req.get('x-forwarded-proto') || req.protocol || 'https' : 'https';
  const reqOrigin = reqHost ? `${reqProto}://${reqHost}`.replace('ais-dev-', 'ais-pre-') : '';

  return {
    botTokenConfigured: Boolean(TELEGRAM_BOT_TOKEN),
    botTokenPrefix: TELEGRAM_BOT_TOKEN ? `${TELEGRAM_BOT_TOKEN.substring(0, 10)}...` : null,
    admins: telegramAdmins,
    customWebAppUrl: CUSTOM_WEB_APP_URL,
    webAppUrl: getTelegramWebAppUrl(),
    adminPanelUrl: getAdminPanelUrl(),
    clientQrToken: CLIENT_QR_TOKEN,
    clientQrUrl: getClientQrWebAppUrl(reqOrigin),
    telegramBotQrUrl: cachedBotInfo?.username ? `https://t.me/${cachedBotInfo.username}?start=qr` : '',
    guideVideo: {
      configured: hasConfiguredGuideVideo(),
      url: GUIDE_VIDEO_URL,
      fileId: GUIDE_VIDEO_FILE_ID,
      fileName: GUIDE_VIDEO_FILE_NAME,
      hasUploadedFile: HAS_UPLOADED_GUIDE_VIDEO || fs.existsSync(GUIDE_VIDEO_PATH),
    },
    botInfo: cachedBotInfo,
    status: TELEGRAM_BOT_TOKEN ? (cachedBotInfo ? 'ACTIVE_POLLING' : 'TOKEN_INVALID') : 'NOT_CONFIGURED',
  };
}

app.get('/api/telegram/config', requireAdminAuth, async (req, res) => {
  if (TELEGRAM_BOT_TOKEN && !cachedBotInfo) {
    cachedBotInfo = await fetchBotMe(TELEGRAM_BOT_TOKEN);
  }
  res.json(buildTelegramConfigPayload(req));
});

app.post('/api/telegram/config', requireAdminAuth, async (req, res) => {
  const { botToken, admins, customWebAppUrl } = req.body || {};

  if (typeof botToken === 'string') {
    const trimmed = botToken.trim();
    // Ignore masked prefix if admin saved without changing token
    if (trimmed !== '' && !trimmed.includes('...')) {
      TELEGRAM_BOT_TOKEN = trimmed;
      cachedBotInfo = null;
    }
  }

  if (Array.isArray(admins)) {
    const deduped = new Map<string, TelegramAdminEntry>();
    admins.forEach((a: any) => {
      const cid = String(a?.chatId || '').trim();
      if (/^-?\d+$/.test(cid)) {
        deduped.set(cid, {
          chatId: cid,
          name: String(a?.name || `Admin ${cid}`).trim(),
          active: a?.active !== false,
        });
      }
    });
    telegramAdmins = Array.from(deduped.values());
  }

  if (typeof customWebAppUrl === 'string') {
    const trimmedUrl = customWebAppUrl.trim();
    if (trimmedUrl === '') {
      CUSTOM_WEB_APP_URL = '';
    } else {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          CUSTOM_WEB_APP_URL = parsed.origin;
        } else {
          return res.status(400).json({ error: "Noto'g'ri Web App URL protokoli." });
        }
      } catch {
        return res.status(400).json({ error: "Noto'g'ri Web App URL formati." });
      }
    }
  }

  if (TELEGRAM_BOT_TOKEN) {
    cachedBotInfo = await fetchBotMe(TELEGRAM_BOT_TOKEN);
    const miniAppUrl = getTelegramWebAppUrl();
    if (miniAppUrl && miniAppUrl.startsWith('http')) {
      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          menu_button: {
            type: 'web_app',
            text: 'Katalog (NDGROUP)',
            web_app: { url: miniAppUrl },
          },
        }),
      }).catch(() => {});
    }
    startTelegramBotPolling();
  } else {
    stopTelegramBotPolling();
  }

  addAuditLog(
    'UPDATE_TELEGRAM_CONFIG',
    'Security',
    `Telegram Bot yangilandi. Faol adminlar: ${telegramAdmins.filter((a) => a.active).length} ta`
  );
  saveCatalogCache();

  res.json({
    success: true,
    ...buildTelegramConfigPayload(req),
  });
});

app.post('/api/telegram/qr-regenerate', requireAdminAuth, (req, res) => {
  CLIENT_QR_TOKEN = crypto.randomBytes(12).toString('hex');
  addAuditLog('REGENERATE_CLIENT_QR', 'Security', 'Mijoz paneli uchun yangi maxsus QR kod yaratildi');
  saveCatalogCache();
  res.json({
    success: true,
    ...buildTelegramConfigPayload(req),
  });
});

app.post('/api/telegram/guide-video', requireAdminAuth, async (req, res) => {
  const { url, fileId, videoBase64, mimeType, fileName } = req.body || {};

  if (typeof videoBase64 === 'string' && videoBase64.trim() !== '') {
    const cleanB64 = videoBase64.replace(/^data:video\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length < 100) {
      return res.status(400).json({ error: "Video fayli bo'sh yoki noto'g'ri." });
    }
    if (buf.length > 15 * 1024 * 1024) {
      return res.status(400).json({ error: 'Video hajmi 15 MB dan oshmasligi kerak (katta video uchun URL yoki Telegram botga yuboring).' });
    }
    const cleanMime = typeof mimeType === 'string' && mimeType.startsWith('video/') ? mimeType : 'video/mp4';
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(GUIDE_VIDEO_PATH, buf);
    } catch (err: any) {
      console.warn('Guide video disk write warning:', err?.message || err);
    }
    if (isTursoConfigured()) {
      await writeSdPhotoToTurso(TURSO_GUIDE_VIDEO_KEY, cleanMime, buf).catch(() => {});
    }
    GUIDE_VIDEO_URL = '';
    GUIDE_VIDEO_FILE_ID = '';
    GUIDE_VIDEO_MIME_TYPE = cleanMime;
    GUIDE_VIDEO_FILE_NAME = String(fileName || 'ndgroup_qollanma.mp4').slice(0, 100);
    HAS_UPLOADED_GUIDE_VIDEO = true;
    addAuditLog('UPDATE_GUIDE_VIDEO', 'Security', `Bot yo'riqnoma videosi yuklandi (${Math.round(buf.length / 1024)} KB)`);
    saveCatalogCache();
    return res.json({ success: true, ...buildTelegramConfigPayload(req) });
  }

  if (typeof fileId === 'string' && fileId.trim() !== '') {
    GUIDE_VIDEO_FILE_ID = fileId.trim().slice(0, 200);
    GUIDE_VIDEO_URL = '';
    HAS_UPLOADED_GUIDE_VIDEO = false;
    GUIDE_VIDEO_FILE_NAME = 'Telegram Video';
    addAuditLog('UPDATE_GUIDE_VIDEO', 'Security', "Bot yo'riqnoma videosi (Telegram file_id) saqlandi");
    saveCatalogCache();
    return res.json({ success: true, ...buildTelegramConfigPayload(req) });
  }

  if (typeof url === 'string' && url.trim() !== '') {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return res.status(400).json({ error: "Noto'g'ri video URL protokoli." });
      }
      GUIDE_VIDEO_URL = parsed.toString();
      GUIDE_VIDEO_FILE_ID = '';
      HAS_UPLOADED_GUIDE_VIDEO = false;
      GUIDE_VIDEO_FILE_NAME = parsed.pathname.split('/').pop() || 'Video URL';
      addAuditLog('UPDATE_GUIDE_VIDEO', 'Security', "Bot yo'riqnoma video havolasi saqlandi");
      saveCatalogCache();
      return res.json({ success: true, ...buildTelegramConfigPayload(req) });
    } catch {
      return res.status(400).json({ error: "Noto'g'ri video URL manzili." });
    }
  }

  return res.status(400).json({ error: 'Video fayl, URL yoki Telegram file_id kiriting.' });
});

app.delete('/api/telegram/guide-video', requireAdminAuth, async (req, res) => {
  GUIDE_VIDEO_URL = '';
  GUIDE_VIDEO_FILE_ID = '';
  GUIDE_VIDEO_FILE_NAME = '';
  HAS_UPLOADED_GUIDE_VIDEO = false;
  try {
    if (fs.existsSync(GUIDE_VIDEO_PATH)) fs.unlinkSync(GUIDE_VIDEO_PATH);
  } catch {
    // ignore
  }
  if (isTursoConfigured()) {
    await tursoPipeline([{ sql: 'DELETE FROM sd_photos WHERE image_id = ?', args: [{ type: 'text', value: TURSO_GUIDE_VIDEO_KEY }] }]).catch(() => {});
  }
  saveCatalogCache();
  addAuditLog('DELETE_GUIDE_VIDEO', 'Security', "Bot yo'riqnoma videosi o'chirildi");
  res.json({ success: true, ...buildTelegramConfigPayload(req) });
});

app.post('/api/telegram/reset', requireAdminAuth, async (_req, res) => {
  stopTelegramBotPolling();
  if (TELEGRAM_BOT_TOKEN) {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook`).catch(() => {});
  }
  TELEGRAM_BOT_TOKEN = '';
  telegramAdmins = [];
  cachedBotInfo = null;
  lastTelegramUpdateId = 0;
  addAuditLog('RESET_TELEGRAM', 'Security', 'Eski Telegram bot va adminlar tozalandi');
  saveCatalogCache();
  res.json({
    success: true,
    botTokenConfigured: false,
    botTokenPrefix: null,
    admins: [],
    botInfo: null,
    status: 'NOT_CONFIGURED',
  });
});

app.post('/api/telegram/test-notification', requireAdminAuth, async (req, res) => {
  const { message } = req.body || {};
  const activeAdmins = telegramAdmins.filter((a) => a.active && a.chatId);

  if (!TELEGRAM_BOT_TOKEN) {
    return res.status(400).json({ success: false, error: 'Bot Token kiritilmagan.' });
  }
  if (activeAdmins.length === 0) {
    return res.status(400).json({ success: false, error: "Kamida bitta faol Admin Chat ID qo'shing." });
  }

  const results: Array<{ chatId: string; name: string; ok: boolean; description?: string }> = [];
  for (const admin of activeAdmins) {
    const testText =
      message ||
      `🔔 <b>TEST BILDIRISHNOMA</b>\n\nHurmatli <b>${admin.name}</b> (<code>${admin.chatId}</code>), Namdistribution group (NDGROUP) mijozlar boti ulandi!`;
    const r: any = await sendTelegramMessage(admin.chatId, testText);
    results.push({
      chatId: admin.chatId,
      name: admin.name,
      ok: Boolean(r?.ok),
      description: r?.description,
    });
  }

  addAuditLog('TELEGRAM_TEST', 'Security', `${activeAdmins.length} ta adminga test xabari yuborildi`);
  res.json({
    success: results.some((r) => r.ok),
    results,
  });
});

async function handleTelegramUpdate(update: any) {
  const appUrl = getTelegramWebAppUrl();

  if (update.callback_query) {
    const cb = update.callback_query;
    const chatId = cb.message?.chat?.id;
    const fromId = cb.from?.id || chatId;
    const data = String(cb.data || '');

    if (data.startsWith('accept_') || data.startsWith('courier_')) {
      if (!isAuthorizedTelegramAdmin(fromId)) {
        await sendTelegramMessage(chatId, '⛔ Ushbu amal faqat tizim adminlari uchun ruxsat etilgan.');
        return;
      }

      if (data.startsWith('accept_')) {
        const orderId = data.replace('accept_', '');
        const ord = orders.find((o) => o.id === orderId);
        if (ord) {
          ord.orderStatus = 'assembling';
          addAuditLog('TELEGRAM_ACTION', 'Orders', `Admin ${fromId} buyurtmani qabul qildi: #${ord.orderNumber}`);
          await sendTelegramMessage(chatId, `✅ <b>Buyurtma #${ord.orderNumber}</b> qabul qilindi va yig'ilmoqda.`);
        }
      } else if (data.startsWith('courier_')) {
        const orderId = data.replace('courier_', '');
        const ord = orders.find((o) => o.id === orderId);
        if (ord) {
          ord.orderStatus = 'in_delivery';
          addAuditLog('TELEGRAM_ACTION', 'Orders', `Admin ${fromId} buyurtmani yetkazishga berdi: #${ord.orderNumber}`);
          await sendTelegramMessage(chatId, `🚚 <b>Buyurtma #${ord.orderNumber}</b> yetkazib berishga chiqarildi.`);
        }
      }
      return;
    }

    if (data === 'guide_video') {
      const sentVideo = await sendTelegramGuideVideo(chatId, appUrl);
      if (!sentVideo) {
        const guideUrl = appUrl && appUrl.startsWith('http') ? `${appUrl.replace(/\/+$/, '')}/?guide=1` : '';
        const guideMsg =
          `🎬 <b>Botdan foydalanish bo'yicha qo'llanma:</b>\n\n` +
          `1️⃣ <b>Telefon va Joylashuv:</b> Pastdagi tugmalar orqali telefon raqam va do'kon joylashuvini yuboring.\n` +
          `2️⃣ <b>Katalog:</b> "🛒 Mijoz Katalogini Ochish" tugmasini bosing va kerakli mahsulotlarni savatga qo'shing.\n` +
          `3️⃣ <b>Buyurtma:</b> Savatda manzilni tekshirib tasdiqlang — buyurtmangiz darhol operatorga boradi!`;
        await sendTelegramMessage(
          chatId,
          guideMsg,
          guideUrl
            ? { inline_keyboard: [[{ text: '▶️ Video Qo‘llanmani Ochish', web_app: { url: guideUrl } }]] }
            : undefined
        );
      }
      return;
    }

    if (data.startsWith('set_guide_msg_')) {
      if (!isAuthorizedTelegramAdmin(fromId)) {
        await sendTelegramMessage(chatId, '⛔ Ushbu amal faqat tizim adminlari uchun ruxsat etilgan.');
        return;
      }
      const key = data.replace('set_guide_msg_', '');
      const picked = pendingAdminVideoSelections.get(key);
      if (!picked) {
        await sendTelegramMessage(chatId, '⚠️ Video ma’lumoti eskirgan. Videoni qaytadan yuboring.');
        return;
      }
      GUIDE_VIDEO_FILE_ID = picked.fileId;
      GUIDE_VIDEO_URL = '';
      GUIDE_VIDEO_MIME_TYPE = picked.mimeType;
      GUIDE_VIDEO_FILE_NAME = picked.fileName;
      HAS_UPLOADED_GUIDE_VIDEO = false;
      saveCatalogCache();
      addAuditLog('UPDATE_GUIDE_VIDEO', 'Security', `Admin ${fromId} Telegram orqali yo'riqnoma video o'rnatdi`);
      await sendTelegramMessage(
        chatId,
        `✅ <b>Yo'riqnoma video muvaffaqiyatli o'rnatildi!</b>\nEndi botga kirgan barcha mijozlarga shu video ko'rsatiladi.`
      );
      return;
    }

    if (data === 'my_orders') {
      const senderOrders = orders.filter((o) => o.customerTelegramId === String(fromId));
      const lastOrder = senderOrders[0];
      if (lastOrder) {
        await sendTelegramMessage(
          chatId,
          `📦 <b>Oxirgi buyurtmangiz:</b> #${lastOrder.orderNumber}\nSumma: <b>${lastOrder.finalTotal.toLocaleString()} UZS</b>\nHolati: <b>${lastOrder.orderStatus}</b>\nManzil: ${lastOrder.deliveryAddress.address}`
        );
      } else {
        await sendTelegramMessage(chatId, `Sizda hali buyurtmalar mavjud emas.`);
      }
    }
    return;
  }

  // Handle Admin sending a tutorial video directly to the bot
  if (update.message && (update.message.video || (update.message.document && String(update.message.document.mime_type || '').startsWith('video/')))) {
    const chatId = update.message.chat.id;
    const fromId = update.message.from?.id || chatId;
    if (isAuthorizedTelegramAdmin(fromId)) {
      const vidObj = update.message.video || update.message.document;
      const fileId = String(vidObj?.file_id || '');
      const mimeType = String(vidObj?.mime_type || 'video/mp4');
      const fileName = String(vidObj?.file_name || 'ndgroup_qollanma.mp4');
      const caption = String(update.message.caption || '').toLowerCase();

      if (fileId && (caption.includes('/setvideo') || caption.includes('yoriqnoma') || caption.includes('qollanma'))) {
        GUIDE_VIDEO_FILE_ID = fileId;
        GUIDE_VIDEO_URL = '';
        GUIDE_VIDEO_MIME_TYPE = mimeType;
        GUIDE_VIDEO_FILE_NAME = fileName;
        HAS_UPLOADED_GUIDE_VIDEO = false;
        saveCatalogCache();
        addAuditLog('UPDATE_GUIDE_VIDEO', 'Security', `Admin ${fromId} botga /setvideo bilan yo'riqnoma video yukladi`);
        await sendTelegramMessage(
          chatId,
          `✅ <b>Yo'riqnoma video saqlandi!</b>\nEndi /start bosgan barcha mijozlarga shu video yuboriladi.`
        );
      } else if (fileId) {
        const msgKey = `${chatId}_${update.message.message_id}`;
        pendingAdminVideoSelections.set(msgKey, { fileId, mimeType, fileName });
        await sendTelegramMessage(
          chatId,
          `🎬 Video qabul qilindi. Buni mijozlar uchun <b>yo'riqnoma videosi</b> sifatida o'rnatasizmi?\n\nTelegram File ID: <code>${fileId}</code>`,
          {
            inline_keyboard: [[{ text: "🎬 Yo'riqnoma Video Qilib O'rnatish", callback_data: `set_guide_msg_${msgKey}` }]],
          }
        );
      }
      return;
    }
  }

  // Handle Client sharing GPS Location directly in Telegram bot chat
  if (update.message && update.message.location) {
    const chatId = update.message.chat.id;
    const fromId = String(update.message.from?.id || chatId);
    const lat = Number(update.message.location.latitude);
    const lng = Number(update.message.location.longitude);
    const senderName = [update.message.from?.first_name, update.message.from?.last_name].filter(Boolean).join(' ') || 'Mijoz';

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const existing = telegramUserProfiles.get(fromId) || { updatedAt: new Date().toISOString() };
      telegramUserProfiles.set(fromId, {
        ...existing,
        name: existing.name || senderName,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        updatedAt: new Date().toISOString(),
      });
      saveCatalogCache();
    }

    const keyboard =
      appUrl && appUrl.startsWith('http')
        ? {
            inline_keyboard: [
              [{ text: '🛒 Mijoz Katalogini Ochish', web_app: { url: appUrl } }],
              [{ text: '🎬 Botdan foydalanish videosi', callback_data: 'guide_video' }],
            ],
          }
        : undefined;

    await sendTelegramMessage(
      chatId,
      `📍 <b>Joylashuvingiz saqlandi!</b> (<code>${lat.toFixed(5)}, ${lng.toFixed(5)}</code>)\nBuyurtma berganingizda ushbu geolokatsiya admin botiga avtomatik yuboriladi.`,
      keyboard
    );
    return;
  }

  if (update.message && update.message.contact) {
    const chatId = update.message.chat.id;
    const fromId = String(update.message.from?.id || chatId);
    const phoneNumber = update.message.contact.phone_number;
    const senderName = update.message.from?.first_name || 'Mijoz';

    const existing = telegramUserProfiles.get(fromId) || { updatedAt: new Date().toISOString() };
    telegramUserProfiles.set(fromId, {
      ...existing,
      phone: phoneNumber,
      name: existing.name || senderName,
      updatedAt: new Date().toISOString(),
    });
    saveCatalogCache();

    const keyboard = appUrl
      ? {
          inline_keyboard: [
            [{ text: '🛒 Mijoz Katalogini Ochish', web_app: { url: appUrl } }],
            [{ text: '🎬 Botdan foydalanish videosi', callback_data: 'guide_video' }],
            [{ text: '📦 Buyurtmalarim', callback_data: 'my_orders' }],
          ],
        }
      : undefined;

    await sendTelegramMessage(
      chatId,
      `✅ <b>Rahmat, ${senderName}!</b> Telefon raqamingiz qabul qilindi: <b>${phoneNumber}</b>.\nEndi pastdagi tugma orqali do'kon joylashuvini ham yuborishingiz yoki katalogni ochishingiz mumkin.`,
      keyboard
    );
    return;
  }

  if (update.message && update.message.text) {
    const chatId = update.message.chat.id;
    const fromId = update.message.from?.id || chatId;
    const text = update.message.text.trim();
    const senderName = update.message.from?.first_name || 'Mijoz';

    if (text === '/myid') {
      await sendTelegramMessage(chatId, `🆔 Sizning Telegram Chat ID raqamingiz: <code>${fromId}</code>`);
      return;
    }

    if (text === '/video') {
      const sent = await sendTelegramGuideVideo(chatId, appUrl);
      if (!sent && appUrl && appUrl.startsWith('http')) {
        await sendTelegramMessage(chatId, `🎬 Botdan foydalanish qo'llanmasini ko'rish:`, {
          inline_keyboard: [[{ text: '▶️ Video Qo‘llanmani Ochish', web_app: { url: `${appUrl.replace(/\/+$/, '')}/?guide=1` } }]],
        });
      }
      return;
    }

    if (text.startsWith('/start') || text === '/help') {
      const isAdminUser = isAuthorizedTelegramAdmin(fromId);
      const welcomeText =
        `<b>Assalomu alaykum, ${senderName}! Namdistribution group (NDGROUP) rasmiy mijozlar botiga xush kelibsiz.</b>\n\n` +
        (isAdminUser
          ? `🛡 Siz <b>Admin</b> sifatida ulangansiz. Yangi mijoz buyurtmalari va geolokatsiyalari sizga darhol yuboriladi.\n💡 Botga video yuborib izohiga <code>/setvideo</code> yozsangiz, mijozlar uchun yo'riqnoma videosi sifatida saqlanadi.`
          : `🛒 Mahsulotlarga buyurtma berish uchun pastdagi <b>Katalog</b> tugmasini bosing. Yetkazib berish tezlashishi uchun telefon raqamingiz va joylashuvingizni ham yuborib qo'yishingiz mumkin.`);

      const contactKeyboard = {
        keyboard: [
          [
            { text: '📱 Telefon raqamni yuborish', request_contact: true },
            { text: '📍 Joylashuvni yuborish', request_location: true },
          ],
        ],
        resize_keyboard: true,
        one_time_keyboard: false,
      };
      await sendTelegramMessage(chatId, welcomeText, contactKeyboard);

      // Automatically send tutorial video if configured on /start
      await sendTelegramGuideVideo(chatId, appUrl);

      if (appUrl && appUrl.startsWith('http')) {
        const inlineRows: any[] = [
          [{ text: '🛒 Mijoz Katalogini Ochish', web_app: { url: appUrl } }],
          [
            hasConfiguredGuideVideo()
              ? { text: '🎬 Botdan foydalanish videosi', callback_data: 'guide_video' }
              : { text: '🎬 Video Qo‘llanmani Ko‘rish', web_app: { url: `${appUrl.replace(/\/+$/, '')}/?guide=1` } },
          ],
        ];
        await sendTelegramMessage(chatId, `Buyurtma berish ilovasini ochish:`, {
          inline_keyboard: inlineRows,
        });
      }
      return;
    }

    const searchRes = products
      .filter((p) => p.nameUz.toLowerCase().includes(text.toLowerCase()) || p.sku.toLowerCase().includes(text.toLowerCase()))
      .slice(0, 5);

    const reply =
      searchRes.length > 0
        ? `🔎 <b>Katalogdan topilgan mahsulotlar:</b>\n\n` +
          searchRes.map((p) => `• <b>${p.nameUz}</b> — ${p.price.toLocaleString()} UZS`).join('\n') +
          `\n\nBuyurtma berish uchun katalog ilovasidan foydalaning.`
        : `Buyurtma rasmiylashtirish va real narx-qoldiqlarni ko'rish uchun pastdagi <b>Katalog</b> tugmasini oching.`;

    const keyboard =
      appUrl && appUrl.startsWith('http')
        ? {
            inline_keyboard: [
              [{ text: '🛒 Mijoz Katalogini Ochish', web_app: { url: appUrl } }],
              [{ text: '🎬 Botdan foydalanish videosi', callback_data: 'guide_video' }],
            ],
          }
        : undefined;

    await sendTelegramMessage(chatId, reply, keyboard);
  }
}

function stopTelegramBotPolling() {
  pollingGeneration += 1;
  if (pollingTimer) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
}

async function startTelegramBotPolling() {
  stopTelegramBotPolling();
  if (!TELEGRAM_BOT_TOKEN) return;

  const myGen = pollingGeneration;
  cachedBotInfo = await fetchBotMe(TELEGRAM_BOT_TOKEN);

  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook`);
  } catch {
    // ignore
  }

  const poll = async () => {
    if (myGen !== pollingGeneration || !TELEGRAM_BOT_TOKEN) return;
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getUpdates?offset=${lastTelegramUpdateId + 1}&timeout=10`
      );
      if (res.ok) {
        const data: any = await res.json();
        if (data.ok && Array.isArray(data.result)) {
          for (const update of data.result) {
            if (myGen !== pollingGeneration) return;
            lastTelegramUpdateId = update.update_id;
            await handleTelegramUpdate(update);
          }
        }
      }
    } catch {
      // retry on next cycle
    } finally {
      if (myGen === pollingGeneration && TELEGRAM_BOT_TOKEN) {
        pollingTimer = setTimeout(poll, 3000);
      }
    }
  };

  poll();
}

// Serve Vite frontend
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  loadCatalogCache();
  await loadStateFromTurso();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'Not found' });
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Namdistribution group (NDGROUP) ERP listening on http://0.0.0.0:${PORT}`);
    if (TELEGRAM_BOT_TOKEN) {
      startTelegramBotPolling();
    }
    if (salesDocState.baseUrl && salesDocState.login && salesDocState.password) {
      runFullSalesDocSync().catch((err) => {
        console.warn('Startup SalesDoctor sync skipped:', err?.message || err);
      });
    }
  });
}

startServer();
