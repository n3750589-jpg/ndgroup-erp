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
