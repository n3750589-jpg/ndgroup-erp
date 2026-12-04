import { Product } from '../types';
import { resolveMediaUrl } from '../services/api';

/**
 * Returns only real product image URL (proxied through authenticated SalesDoctor photo route when applicable)
 * or empty string if no image is assigned — never substitutes fake stock photos.
 */
export function getAutoProductImage(product: { image?: string }): string {
  if (product.image && product.image.trim() !== '' && !product.image.includes('placeholder_broken')) {
    return resolveMediaUrl(product.image);
  }
  return '';
}

/**
 * Calculates total stock across all warehouses/branches or for a specific branch
 */
export function getTotalStock(product: Product, branchId?: string): number {
  if (!product.stockByBranch) return 0;
  if (branchId) {
    return Number(product.stockByBranch[branchId]) || 0;
  }
  const stockValues = Object.values(product.stockByBranch) as number[];
  return stockValues.reduce((acc, curr) => acc + (Number(curr) || 0), 0);
}

/**
 * Checks if product is in stock
 */
export function isProductInStock(product: Product, branchId?: string): boolean {
  return getTotalStock(product, branchId) > 0;
}

/**
 * Extracts normalized product identifier/search keyword from a scanned QR code or barcode
 */
export function extractSearchTermFromQr(rawCode: string): string {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed) return '';

  if (/^NDPROD:/i.test(trimmed)) {
    return trimmed.replace(/^NDPROD:/i, '').trim();
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const paramKeys = ['product', 'sku', 'barcode', 'code', 'id', 'q', 'search'];
      for (const k of paramKeys) {
        const val = parsed.searchParams.get(k)?.trim();
        if (val) return val;
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        return decodeURIComponent(segments[segments.length - 1]);
      }
    } catch {
      // fall through
    }
  }

  return trimmed;
}

/**
 * Finds the best matching product by scanned QR code, barcode, SKU, or product ID
 */
export function findProductByScannedCode(rawCode: string, productList: Product[]): Product | undefined {
  const term = extractSearchTermFromQr(rawCode);
  if (!term) return undefined;

  const lower = term.toLowerCase();
  const compact = lower.replace(/[\s-]+/g, '');

  const exact = productList.find((p) => {
    const candidates = [p.barcode, p.sku, p.id, p.salesDocId, p.salesDocCode1C].filter(Boolean) as string[];
    return candidates.some((c) => {
      const cl = c.trim().toLowerCase();
      return cl === lower || cl.replace(/[\s-]+/g, '') === compact;
    });
  });
  if (exact) return exact;

  return productList.find(
    (p) =>
      p.nameUz.toLowerCase().includes(lower) ||
      (p.nameRu && p.nameRu.toLowerCase().includes(lower)) ||
      (p.barcode && p.barcode.toLowerCase().includes(lower)) ||
      (p.sku && p.sku.toLowerCase().includes(lower))
  );
}

