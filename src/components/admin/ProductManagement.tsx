import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { printElementById } from '../../utils/printUtils';
import { exportToExcel } from '../../utils/excelUtils';
import {
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  List,
  Grid,
  MoreVertical,
  Filter,
  X,
  Edit2,
  Trash2,
  Copy,
  Printer,
  Package,
  Upload,
  RefreshCw,
  QrCode,
  Eye,
  EyeOff,
  FolderKanban,
  CheckSquare,
  Square,
} from 'lucide-react';
import { Product, Category, Branch } from '../../types';
import {
  fetchProducts,
  fetchCategories,
  fetchBranches,
  createProduct,
  updateProduct,
  updateCategory,
  bulkUpdateCategoryVisibility,
  bulkUpdateProductVisibility,
  syncSalesDoc,
  resolveMediaUrl,
} from '../../services/api';
import {
  getAutoProductImage,
  getTotalStock,
  extractSearchTermFromQr,
  findProductByScannedCode,
} from '../../utils/productUtils';
import { downloadTemplateById } from '../../utils/templateUtils';
import { QrScannerModal } from '../common/QrScannerModal';

export const ProductManagement: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);

  const [managementView, setManagementView] = useState<'products' | 'categories'>('products');
  const [activeTab, setActiveTab] = useState<'sellable' | 'withdrawn' | 'hidden' | 'all'>('all');
  const [showFilter, setShowFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [onlyHasBarcode, setOnlyHasBarcode] = useState(false);
  const [minPriceFilter, setMinPriceFilter] = useState<string>('');
  const [maxPriceFilter, setMaxPriceFilter] = useState<string>('');

  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [isUpdatingVisibility, setIsUpdatingVisibility] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);

  const [viewStyle, setViewStyle] = useState<'list' | 'grid'>('list');
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [barcodePrintProduct, setBarcodePrintProduct] = useState<Product | null>(null);
  const [barcodeQrDataUrl, setBarcodeQrDataUrl] = useState<string>('');

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Modal State for Add / Edit Product
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [nameUz, setNameUz] = useState('');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [price, setPrice] = useState(0);
  const [costPrice, setCostPrice] = useState(0);
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState<'kg' | 'dona' | 'litr' | 'quti' | 'pachka'>('dona');
  const [brand, setBrand] = useState('');
  const [sizesInput, setSizesInput] = useState('');
  const [colorsInput, setColorsInput] = useState('');
  const [stockCount, setStockCount] = useState(0);
  const [image, setImage] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!barcodePrintProduct) {
      setBarcodeQrDataUrl('');
      return;
    }
    const payload = barcodePrintProduct.barcode || barcodePrintProduct.sku || barcodePrintProduct.id;
    QRCode.toDataURL(payload, { width: 180, margin: 1 })
      .then((url) => setBarcodeQrDataUrl(url))
      .catch(() => setBarcodeQrDataUrl(''));
  }, [barcodePrintProduct]);

  const loadData = async () => {
    const [pList, cList, bList] = await Promise.all([
      fetchProducts(),
      fetchCategories(),
      fetchBranches(),
    ]);
    setProducts(pList);
    setCategories(cList);
    setBranches(bList);
  };

  const handleToggleSingleProductVisibility = async (p: Product) => {
    setIsUpdatingVisibility(true);
    try {
      const nextHidden = !Boolean(p.isHidden);
      const updated = await updateProduct(p.id, { isHidden: nextHidden });
      setProducts((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
      setSyncMessage(
        `"${p.nameUz}" ${nextHidden ? "vaqtincha o'chirildi (mijozlarga ko'rinmaydi)." : 'qayta yoqildi.'}`
      );
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "Holatni o'zgartirib bo'lmadi"}`);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const handleBulkProductVisibility = async (isHidden: boolean) => {
    if (selectedProductIds.length === 0) return;
    setIsUpdatingVisibility(true);
    try {
      const res = await bulkUpdateProductVisibility(selectedProductIds, isHidden);
      setProducts(res.products);
      setSelectedProductIds([]);
      setSyncMessage(
        `${res.updatedCount} ta mahsulot ${isHidden ? "vaqtincha o'chirildi." : 'qayta yoqildi.'}`
      );
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "Ommaviy o'zgartirishda xatolik"}`);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const handleToggleCategoryTop = async (c: Category) => {
    setIsUpdatingVisibility(true);
    try {
      const updated = await updateCategory(c.id, { isTop: !c.isTop });
      setCategories((prev) => prev.map((item) => (item.id === c.id ? updated : item)));
      setSyncMessage(`"${c.nameUz}" ${!c.isTop ? 'TOP kategoriya qilindi.' : "TOP ro'yxatidan olindi."}`);
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "TOP holatini o'zgartirib bo'lmadi"}`);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  // Kategoriya rasmi: brauzerda 320px gacha kichraytirib (WEBP), serverga yuboriladi
  const handleCategoryImage = async (c: Category, file: File | null) => {
    setIsUpdatingVisibility(true);
    try {
      let imageUrl = '';
      if (file) {
        if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw new Error('Faqat PNG, JPG yoki WEBP rasm');
        const src: string = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(new Error("Rasmni o'qib bo'lmadi"));
          fr.readAsDataURL(file);
        });
        const img: HTMLImageElement = await new Promise((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => reject(new Error("Rasmni ochib bo'lmadi"));
          im.src = src;
        });
        const scale = Math.min(1, 320 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        imageUrl = canvas.toDataURL('image/webp', 0.85);
        if (!imageUrl.startsWith('data:image/webp')) imageUrl = canvas.toDataURL('image/png');
      }
      const updated = await updateCategory(c.id, { imageUrl });
      setCategories((prev) => prev.map((item) => (item.id === c.id ? updated : item)));
      setSyncMessage(`"${c.nameUz}" kategoriyasi rasmi ${file ? 'yangilandi' : "olib tashlandi"}.`);
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "Rasmni saqlab bo'lmadi"}`);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const handleToggleProductTop = async (p: Product) => {
    setIsUpdatingVisibility(true);
    try {
      const updated = await updateProduct(p.id, { isPopular: !p.isPopular });
      setProducts((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
      setSyncMessage(`"${p.nameUz}" ${!p.isPopular ? 'TOP mahsulot qilindi.' : "TOP ro'yxatidan olindi."}`);
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "TOP holatini o'zgartirib bo'lmadi"}`);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const handleToggleSingleCategoryVisibility = async (c: Category) => {
    setIsUpdatingVisibility(true);
    try {
      const nextHidden = !Boolean(c.isHidden);
      const updated = await updateCategory(c.id, { isHidden: nextHidden });
      setCategories((prev) => prev.map((item) => (item.id === c.id ? updated : item)));
      setSyncMessage(
        `"${c.nameUz}" kategoriyasi ${nextHidden ? "vaqtincha o'chirildi (ichidagi tovarlar mijozlarga ko'rinmaydi)." : 'qayta yoqildi.'}`
      );
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "Kategoriya holatini o'zgartirib bo'lmadi"}`);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const handleBulkCategoryVisibility = async (isHidden: boolean) => {
    if (selectedCategoryIds.length === 0) return;
    setIsUpdatingVisibility(true);
    try {
      const res = await bulkUpdateCategoryVisibility(selectedCategoryIds, isHidden);
      setCategories(res.categories);
      setSelectedCategoryIds([]);
      setSyncMessage(
        `${res.updatedCount} ta kategoriya ${isHidden ? "vaqtincha o'chirildi." : 'qayta yoqildi.'}`
      );
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "Kategoriyalarni o'zgartirishda xatolik"}`);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const handleQrSearchDetected = (rawCode: string) => {
    setManagementView('products');
    const matched = findProductByScannedCode(rawCode, products);
    const term = matched ? matched.sku || matched.barcode || matched.nameUz : extractSearchTermFromQr(rawCode);
    setSearchQuery(term);
    setCurrentPage(1);
    if (matched) {
      setSyncMessage(`QR bo'yicha topildi: ${matched.nameUz}`);
    } else if (term) {
      setSyncMessage(`"${term}" bo'yicha qidiruv qo'llandi.`);
    }
  };

  const handleQuickSalesDocSync = async () => {
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const res = await syncSalesDoc();
      if (res.success) {
        await loadData();
        setSyncMessage(
          `Sinxronizatsiya muvaffaqiyatli: ${res.config.syncedCounts.products} ta mahsulot, ${res.config.syncedCounts.categories} ta kategoriya yangilandi.`
        );
      } else {
        setSyncMessage(`Xatolik: ${res.error || "SalesDoctor bilan sinxronlab bo'lmadi"}`);
      }
    } catch (err: any) {
      setSyncMessage(`Xatolik: ${err?.message || "SalesDoctor ulanishini tekshiring"}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleOpenAddModal = () => {
    setEditingProduct(null);
    setNameUz('');
    setDescription('');
    setSku('');
    setBarcode('');
    setPrice(0);
    setCostPrice(0);
    setCategoryId(categories[0]?.id || '');
    setUnit('dona');
    setBrand('');
    setSizesInput('');
    setColorsInput('');
    setStockCount(0);
    setImage('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (p: Product) => {
    setEditingProduct(p);
    setNameUz(p.nameUz);
    setDescription(p.description || '');
    setSku(p.sku);
    setBarcode(p.barcode);
    setPrice(p.price);
    setCostPrice(p.costPrice);
    setCategoryId(p.categoryId);
    setUnit((p.unit as any) || 'dona');
    setBrand(p.brand || '');
    setSizesInput((p.sizes || []).join(', '));
    setColorsInput((p.colors || []).join(', '));
    setStockCount(getTotalStock(p));
    setImage(p.image || '');
    setIsModalOpen(true);
    setActiveMenuId(null);
  };

  const handleDuplicateProduct = async (p: Product) => {
    const newP = await createProduct({
      ...p,
      id: undefined,
      nameUz: `${p.nameUz} (Kopiya)`,
      nameRu: `${p.nameRu} (Kopiya)`,
      sku: p.sku ? `${p.sku}-DUP` : '',
      barcode: p.barcode ? `${p.barcode}-DUP` : '',
    });
    setProducts((prev) => [newP, ...prev]);
    setActiveMenuId(null);
  };

  const handleDeleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((item) => item.id !== id));
    setActiveMenuId(null);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();

    const parsedSizes = sizesInput
      ? sizesInput.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    const parsedColors = colorsInput
      ? colorsInput.split(',').map((c) => c.trim()).filter(Boolean)
      : [];

    const firstBranchId = branches[0]?.id || 'wh_main';
    const newStockByBranch: Record<string, number> = editingProduct?.stockByBranch
      ? { ...editingProduct.stockByBranch, [firstBranchId]: stockCount }
      : { [firstBranchId]: stockCount };

    if (editingProduct) {
      const updated = await updateProduct(editingProduct.id, {
        nameUz,
        nameRu: nameUz,
        nameEn: nameUz,
        description,
        sku,
        barcode,
        price,
        costPrice,
        categoryId,
        unit,
        brand,
        sizes: parsedSizes,
        colors: parsedColors,
        stockByBranch: newStockByBranch,
        image: image.trim(),
      });
      setProducts((prev) => prev.map((item) => (item.id === editingProduct.id ? updated : item)));
    } else {
      const newP = await createProduct({
        nameUz,
        nameRu: nameUz,
        nameEn: nameUz,
        description,
        sku,
        barcode,
        price,
        costPrice,
        categoryId,
        unit,
        brand,
        sizes: parsedSizes,
        colors: parsedColors,
        image: image.trim(),
        stockByBranch: newStockByBranch,
      });
      setProducts((prev) => [newP, ...prev]);
    }
    setIsModalOpen(false);
  };

  const exportExcelCSV = () => {
    exportToExcel({
      filename: `tovar_katalogi_${Date.now()}`,
      title: 'NDGROUP — Tovar Katalogi va Qoldiqlar',
      subtitle: `Filtr bo'yicha jami: ${filteredProducts.length} ta tovar`,
      columns: [
        { header: '№', key: 'index', align: 'center' },
        { header: 'Mahsulot Nomi', key: 'name', align: 'left' },
        { header: 'Shtrixkod', key: 'barcode', align: 'center' },
        { header: 'SKU', key: 'sku', align: 'center' },
        { header: 'Brend / Ishlab chiqaruvchi', key: 'brand', align: 'left' },
        { header: 'Birlik', key: 'unit', align: 'center' },
        { header: "Ombor Qoldig'i", key: 'stock', align: 'center' },
        { header: 'Sotish Narxi (UZS)', key: 'price', align: 'right' },
      ],
      data: filteredProducts.map((p, idx) => ({
        index: idx + 1,
        name: p.nameUz,
        barcode: p.barcode || '-',
        sku: p.sku || '-',
        brand: p.brand || '-',
        unit: p.unit || 'dona',
        stock: getTotalStock(p),
        price: p.price.toLocaleString('uz-UZ'),
      })),
      summary: {
        name: 'JAMI MAHSULOTLAR:',
        stock: `${filteredProducts.reduce((sum, p) => sum + getTotalStock(p), 0)}`,
      },
    });
  };

  const uniqueBrands = Array.from(new Set(products.map((p) => p.brand).filter(Boolean) as string[]));
  const disabledCategoryIds = new Set(categories.filter((c) => Boolean(c.isHidden)).map((c) => c.id));
  const hiddenProductsCount = products.filter((p) => Boolean(p.isHidden)).length;
  const hiddenCategoriesCount = categories.filter((c) => Boolean(c.isHidden)).length;

  const filteredProducts = products.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    const matchSearch =
      !q ||
      p.nameUz.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      (p.salesDocId && p.salesDocId.toLowerCase().includes(q)) ||
      (p.salesDocCode1C && p.salesDocCode1C.toLowerCase().includes(q)) ||
      (p.brand && p.brand.toLowerCase().includes(q));

    let matchTab = true;
    const totalStock = getTotalStock(p);
    if (activeTab === 'sellable') matchTab = totalStock > 0 && !p.isHidden && !disabledCategoryIds.has(p.categoryId);
    if (activeTab === 'withdrawn') matchTab = totalStock <= 0;
    if (activeTab === 'hidden') matchTab = Boolean(p.isHidden);

    const matchCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
    const matchBrand = selectedBrand === 'all' || p.brand === selectedBrand;
    const matchBarcode = !onlyHasBarcode || (p.barcode && p.barcode !== 'None' && p.barcode.length > 3);

    const minP = minPriceFilter ? Number(minPriceFilter) : 0;
    const maxP = maxPriceFilter ? Number(maxPriceFilter) : Infinity;
    const matchPrice = p.price >= minP && p.price <= maxP;

    return matchSearch && matchTab && matchCat && matchBrand && matchBarcode && matchPrice;
  });

  const filteredCategories = categories.filter((c) => {
    const q = categorySearchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      c.nameUz.toLowerCase().includes(q) ||
      (c.nameRu && c.nameRu.toLowerCase().includes(q)) ||
      (c.salesDocId && c.salesDocId.toLowerCase().includes(q))
    );
  });

  const totalPages = Math.ceil(filteredProducts.length / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedProducts = filteredProducts.slice(startIndex, startIndex + pageSize);

  const allPageProductsSelected =
    paginatedProducts.length > 0 && paginatedProducts.every((p) => selectedProductIds.includes(p.id));

  const togglePageProductSelection = () => {
    if (allPageProductsSelected) {
      const pageSet = new Set(paginatedProducts.map((p) => p.id));
      setSelectedProductIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      const merged = new Set([...selectedProductIds, ...paginatedProducts.map((p) => p.id)]);
      setSelectedProductIds(Array.from(merged));
    }
  };

  const toggleSingleProductSelection = (id: string) => {
    setSelectedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const allFilteredCategoriesSelected =
    filteredCategories.length > 0 && filteredCategories.every((c) => selectedCategoryIds.includes(c.id));

  const toggleAllCategorySelection = () => {
    if (allFilteredCategoriesSelected) {
      const catSet = new Set(filteredCategories.map((c) => c.id));
      setSelectedCategoryIds((prev) => prev.filter((id) => !catSet.has(id)));
    } else {
      const merged = new Set([...selectedCategoryIds, ...filteredCategories.map((c) => c.id)]);
      setSelectedCategoryIds(Array.from(merged));
    }
  };

  const toggleSingleCategorySelection = (id: string) => {
    setSelectedCategoryIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedBrand('all');
    setOnlyHasBarcode(false);
    setMinPriceFilter('');
    setMaxPriceFilter('');
  };

  const getCategoryName = (catId: string) =>
    categories.find((c) => c.id === catId)?.nameUz || '-';

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden text-xs text-slate-800 font-sans">
      <button id="tradeuz-add-product-trigger" className="hidden" onClick={handleOpenAddModal}></button>

      {/* 1. MANAGEMENT VIEW & SUB-TABS BAR */}
      <div className="border-b border-slate-200 bg-white px-4 py-1.5 flex flex-wrap items-center justify-between gap-3 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-4">
          {/* Primary Segmented View Switcher: Products vs Categories */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setManagementView('products')}
              className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                managementView === 'products'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-red-600" />
              <span>Mahsulotlar ({products.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setManagementView('categories')}
              className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                managementView === 'categories'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5 text-indigo-600" />
              <span>
                Kategoriyalar ({categories.length}
                {hiddenCategoriesCount > 0 ? ` · ${hiddenCategoriesCount} o'chirilgan` : ''})
              </span>
            </button>
          </div>

          {managementView === 'products' && (
            <div className="flex items-center gap-5">
              {[
                { id: 'all', label: `Barchasi (${products.length})` },
                { id: 'sellable', label: 'Sotuvda bor' },
                { id: 'withdrawn', label: 'Qoldiq 0' },
                { id: 'hidden', label: `O'chirilgan (${hiddenProductsCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id as any);
                    setCurrentPage(1);
                  }}
                  className={`py-2.5 text-xs font-medium transition-all relative whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id ? 'text-blue-600 font-bold' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  {activeTab === tab.id && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={handleQuickSalesDocSync}
          disabled={isSyncing}
          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'Sinxronlanmoqda...' : 'SalesDoctor Sinxronlash'}</span>
        </button>
      </div>

      {syncMessage && (
        <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-200 text-indigo-900 font-semibold text-xs flex items-center justify-between gap-2">
          <span>{syncMessage}</span>
          <button onClick={() => setSyncMessage(null)} className="text-indigo-700 hover:text-indigo-950 p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {managementView === 'categories' ? (
        <div className="p-4 space-y-3 bg-slate-50">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Kategoriya nomi bo'yicha qidirish..."
                value={categorySearchQuery}
                onChange={(e) => setCategorySearchQuery(e.target.value)}
                className="w-full bg-slate-50 text-slate-900 text-xs pl-9 pr-8 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-indigo-500"
              />
              {categorySearchQuery && (
                <button
                  onClick={() => setCategorySearchQuery('')}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="text-[11px] text-slate-600 font-medium">
              O&apos;chirilgan kategoriyalar va ularning mahsulotlari mijoz ilovasida vaqtincha ko&apos;rinmaydi.
            </div>
          </div>

          {selectedCategoryIds.length > 0 && (
            <div className="bg-slate-900 text-white px-4 py-2.5 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-md">
              <span className="text-xs font-bold tabular-nums">
                Tanlangan: {selectedCategoryIds.length} ta kategoriya
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={isUpdatingVisibility}
                  onClick={() => handleBulkCategoryVisibility(true)}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Vaqtincha o&apos;chirish</span>
                </button>
                <button
                  type="button"
                  disabled={isUpdatingVisibility}
                  onClick={() => handleBulkCategoryVisibility(false)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Qayta yoqish</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCategoryIds([])}
                  className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Bekor qilish
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2.5 w-10 text-center">
                    <button
                      type="button"
                      onClick={toggleAllCategorySelection}
                      className="text-slate-600 hover:text-slate-900 inline-flex items-center justify-center cursor-pointer"
                      aria-label="Barcha kategoriyalarni tanlash"
                    >
                      {allFilteredCategoriesSelected ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="p-2.5 font-bold">Kategoriya nomi</th>
                  <th className="p-2.5 font-bold text-center">Jami tovarlar</th>
                  <th className="p-2.5 font-bold text-center">Omborda bori</th>
                  <th className="p-2.5 font-bold text-center">Mijozlarga ko&apos;rinishi</th>
                  <th className="p-2.5 font-bold text-right">Boshqarish</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCategories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      Kategoriya topilmadi.
                    </td>
                  </tr>
                ) : (
                  filteredCategories.map((cat) => {
                    const catProducts = products.filter((p) => p.categoryId === cat.id);
                    const inStockCount = catProducts.filter((p) => getTotalStock(p) > 0 && !p.isHidden).length;
                    const isChecked = selectedCategoryIds.includes(cat.id);
                    const isDisabled = Boolean(cat.isHidden);

                    return (
                      <tr key={cat.id} className={isDisabled ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                        <td className="p-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSingleCategorySelection(cat.id)}
                            className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                          />
                        </td>
                        <td className="p-2.5 font-bold text-slate-900">
                          <div className="flex items-center gap-2 flex-wrap">
                            <label
                              title="Kategoriya rasmi (mijoz panelidagi yumaloq belgi)"
                              className="relative w-9 h-9 shrink-0 rounded-full border border-slate-300 bg-white overflow-hidden flex items-center justify-center cursor-pointer hover:border-indigo-400"
                            >
                              {cat.imageUrl ? (
                                <img src={cat.imageUrl} alt="" className="w-full h-full object-contain" />
                              ) : (
                                <span className="text-[9px] font-bold text-slate-400 leading-none text-center">+ rasm</span>
                              )}
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                disabled={isUpdatingVisibility}
                                onChange={(e) => {
                                  const f = e.target.files?.[0] || null;
                                  e.target.value = '';
                                  if (f) handleCategoryImage(cat, f);
                                }}
                              />
                            </label>
                            <span>{cat.nameUz}</span>
                            {cat.imageUrl && (
                              <button
                                type="button"
                                disabled={isUpdatingVisibility}
                                onClick={() => handleCategoryImage(cat, null)}
                                title="Rasmni olib tashlash"
                                className="px-1.5 py-0.5 rounded-md text-[10px] font-bold border border-slate-300 text-slate-500 hover:text-rose-700 hover:border-rose-400 cursor-pointer disabled:opacity-50"
                              >
                                × rasm
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isUpdatingVisibility}
                              onClick={() => handleToggleCategoryTop(cat)}
                              title="Mijoz panelida TOP qatorida ko'rsatish"
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black border cursor-pointer disabled:opacity-50 ${
                                cat.isTop
                                  ? 'bg-amber-400 text-amber-950 border-amber-500'
                                  : 'bg-white text-slate-400 border-slate-300 hover:text-amber-700 hover:border-amber-400'
                              }`}
                            >
                              ★ TOP
                            </button>
                          </div>
                        </td>
                        <td className="p-2.5 text-center font-mono tabular-nums text-slate-600">
                          {catProducts.length}
                        </td>
                        <td className="p-2.5 text-center font-mono tabular-nums font-bold text-emerald-700">
                          {inStockCount}
                        </td>
                        <td className="p-2.5 text-center">
                          <span
                            className={`inline-flex items-center gap-1 font-bold text-[11px] px-2 py-0.5 rounded-md ${
                              isDisabled ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isDisabled ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{isDisabled ? "O'chirilgan" : 'Faol'}</span>
                          </span>
                        </td>
                        <td className="p-2.5 text-right">
                          <button
                            type="button"
                            disabled={isUpdatingVisibility}
                            onClick={() => handleToggleSingleCategoryVisibility(cat)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                              isDisabled
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-slate-100 hover:bg-rose-600 text-slate-800 hover:text-white border border-slate-300'
                            }`}
                          >
                            {isDisabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            <span>{isDisabled ? 'Yoqish' : "Vaqtincha o'chirish"}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
      {/* 2. FILTER & SEARCH CONTROL BAR */}
      <div className="p-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-slate-600">
        <button
          onClick={() => setShowFilter(!showFilter)}
          className={`flex items-center gap-1 font-medium text-xs py-1 px-2.5 rounded transition-colors ${
            showFilter ? 'bg-blue-600 text-white font-bold' : 'text-blue-600 hover:bg-blue-50'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          <span>{showFilter ? 'Filtrni yopish' : 'Filtr'}</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFilter ? 'rotate-180' : ''}`} />
        </button>

        <div className="flex items-center gap-1.5 flex-1 max-w-lg mx-auto">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Mahsulot nomi, shtrix-kod, SKU yoki QR..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-slate-50 hover:bg-slate-100/80 focus:bg-white text-slate-800 text-xs pl-3 pr-8 py-1.5 rounded-md border border-slate-200 focus:outline-none focus:border-blue-500 transition-all placeholder:text-slate-400"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700"
                aria-label="Tozalash"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-2 pointer-events-none" />
            )}
          </div>
          <button
            type="button"
            onClick={() => setIsQrScannerOpen(true)}
            className="bg-slate-900 hover:bg-red-600 text-white px-2.5 py-1.5 rounded-md text-xs font-bold flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
            title="QR kod / shtrix-kodni skanerlash"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Skaner</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <button
            onClick={() => downloadTemplateById('products')}
            className="flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-extrabold py-1 px-2.5 rounded transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Shablon</span>
          </button>

          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="bg-slate-50 border border-slate-200 text-slate-700 rounded px-2 py-1 focus:outline-none cursor-pointer"
          >
            <option value={20}>20</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
            <option value={200}>200</option>
          </select>

          <span className="text-slate-500 text-[11px] font-mono">
            {filteredProducts.length > 0
              ? `${startIndex + 1} - ${Math.min(startIndex + pageSize, filteredProducts.length)}`
              : '0'}{' '}
            / {filteredProducts.length}
          </span>

          <div className="flex items-center gap-0.5 text-slate-600">
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1 disabled:opacity-30 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-1 font-bold text-[11px]">
              {currentPage} / {totalPages}
            </span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 disabled:opacity-30 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
            <button
              onClick={() => setViewStyle('list')}
              className={`p-1 rounded transition-colors ${
                viewStyle === 'list' ? 'bg-blue-600 text-white font-bold' : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewStyle('grid')}
              className={`p-1 rounded transition-colors ${
                viewStyle === 'grid' ? 'bg-blue-600 text-white font-bold' : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={exportExcelCSV}
            className="p-1 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
            title="Excel eksport"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* EXPANDABLE ADVANCED FILTER PANEL */}
      {showFilter && (
        <div className="p-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="text-slate-600 block mb-1 font-semibold">Kategoriya:</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full bg-white border border-slate-300 p-1.5 rounded-md text-slate-800"
            >
              <option value="all">Barcha kategoriyalar</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameUz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-slate-600 block mb-1 font-semibold">Brend:</label>
            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              className="w-full bg-white border border-slate-300 p-1.5 rounded-md text-slate-800"
            >
              <option value="all">Barcha brendlar</option>
              {uniqueBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-slate-600 block mb-1 font-semibold">Narx diapazoni (UZS):</label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                placeholder="Min"
                value={minPriceFilter}
                onChange={(e) => setMinPriceFilter(e.target.value)}
                className="w-full bg-white border border-slate-300 p-1.5 rounded-md text-slate-800"
              />
              <span className="text-slate-400">-</span>
              <input
                type="number"
                placeholder="Max"
                value={maxPriceFilter}
                onChange={(e) => setMaxPriceFilter(e.target.value)}
                className="w-full bg-white border border-slate-300 p-1.5 rounded-md text-slate-800"
              />
            </div>
          </div>

          <div className="flex items-end justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={onlyHasBarcode}
                onChange={(e) => setOnlyHasBarcode(e.target.checked)}
                className="rounded text-blue-600 focus:ring-blue-500"
              />
              <span className="text-slate-700 font-medium">Faqat shtrix-kodli</span>
            </label>

            <button
              onClick={resetFilters}
              className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded-md font-semibold text-xs"
            >
              Tozalash
            </button>
          </div>
        </div>
      )}

      {selectedProductIds.length > 0 && (
        <div className="bg-slate-900 text-white px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold tabular-nums">
            Tanlangan: {selectedProductIds.length} ta mahsulot
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={isUpdatingVisibility}
              onClick={() => handleBulkProductVisibility(true)}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Vaqtincha o&apos;chirish</span>
            </button>
            <button
              type="button"
              disabled={isUpdatingVisibility}
              onClick={() => handleBulkProductVisibility(false)}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Qayta yoqish</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedProductIds([])}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Bekor qilish
            </button>
          </div>
        </div>
      )}

      {/* 3. DISPLAY VIEW (LIST vs GRID) */}
      {paginatedProducts.length === 0 ? (
        <div className="p-10 text-center space-y-2 text-slate-500">
          <Package className="w-10 h-10 mx-auto text-slate-300" />
          <p className="font-bold text-slate-700">Katalog bo&apos;sh</p>
          <p className="text-[11px]">
            SalesDoctor API V2 dan real mahsulot, narx va qoldiqlarni sinxronlang.
          </p>
        </div>
      ) : viewStyle === 'list' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="bg-[#24275f] text-white font-semibold border-b border-indigo-900">
                <th className="p-1.5 w-8 text-center border-r border-indigo-900">
                  <button
                    type="button"
                    onClick={togglePageProductSelection}
                    className="inline-flex items-center justify-center text-white hover:text-amber-300 cursor-pointer"
                    aria-label="Sahifadagi tovarlarni tanlash"
                  >
                    {allPageProductsSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  </button>
                </th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Mahsulot nomi</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Shtrix-kod</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">SKU / ID</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Kategoriya</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Brend</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900 text-right">Sotish Narxi</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900 text-center">Holat</th>
                <th className="p-1.5 w-12 text-center font-semibold">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white text-slate-800">
              {paginatedProducts.map((p) => {
                const isBarcodeSet = p.barcode && p.barcode !== 'None' && p.barcode.length > 3;
                const isMenuOpen = activeMenuId === p.id;
                const imgSrc = resolveMediaUrl(getAutoProductImage(p));
                const isChecked = selectedProductIds.includes(p.id);
                const isProdHidden = Boolean(p.isHidden);
                const isCatHidden = Boolean(p.categoryId && disabledCategoryIds.has(p.categoryId));

                return (
                  <tr
                    key={p.id}
                    className={`transition-colors ${
                      isProdHidden || isCatHidden
                        ? 'bg-rose-50/40 hover:bg-rose-50/70'
                        : 'hover:bg-blue-50/70 even:bg-slate-50/50'
                    }`}
                  >
                    <td className="p-1.5 text-center border-r border-slate-200">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSingleProductSelection(p.id)}
                        className="w-3.5 h-3.5 accent-blue-600 rounded cursor-pointer"
                      />
                    </td>
                    <td className="p-1.5 border-r border-slate-200">
                      <div className="flex items-center gap-1.5">
                        {!failedImages[p.id] && imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={p.nameUz}
                            onError={() => setFailedImages((prev) => ({ ...prev, [p.id]: true }))}
                            className="w-7 h-7 object-contain rounded shrink-0 bg-slate-50 border border-slate-200 p-0.5"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded shrink-0 bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
                            <Package className="w-3.5 h-3.5" />
                          </div>
                        )}
                        <div>
                          <span className="font-bold text-slate-900 text-[11px] block">{p.nameUz}</span>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            {getTotalStock(p) <= 0 ? (
                              <span className="text-[9px] bg-rose-100 text-rose-700 font-bold px-1 rounded">
                                Tugagan (0)
                              </span>
                            ) : (
                              <span className="text-[9px] bg-emerald-50 text-emerald-700 font-medium px-1 rounded tabular-nums">
                                Ombor: {getTotalStock(p)} {p.unit || 'dona'}
                              </span>
                            )}
                            {isCatHidden && (
                              <span className="text-[9px] bg-amber-100 text-amber-800 font-bold px-1 rounded">
                                Kategoriya o&apos;chirilgan
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={isUpdatingVisibility}
                              onClick={() => handleToggleProductTop(p)}
                              title="Mijoz panelida TOP belgisi bilan ko'rsatish"
                              className={`text-[9px] font-black px-1.5 rounded border cursor-pointer disabled:opacity-50 ${
                                p.isPopular
                                  ? 'bg-amber-400 text-amber-950 border-amber-500'
                                  : 'bg-white text-slate-400 border-slate-300 hover:text-amber-700 hover:border-amber-400'
                              }`}
                            >
                              ★ TOP
                            </button>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="p-1.5 border-r border-slate-200 text-[10px]">
                      {isBarcodeSet ? (
                        <span className="font-mono text-slate-800 bg-slate-100 px-1 py-0.5 rounded border border-slate-200">
                          {p.barcode}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>

                    <td className="p-1.5 border-r border-slate-200 font-mono text-[10px] text-slate-700">
                      {p.sku || p.salesDocId || '-'}
                    </td>

                    <td className="p-1.5 border-r border-slate-200 text-slate-700 font-medium">
                      {getCategoryName(p.categoryId)}
                    </td>

                    <td className="p-1.5 border-r border-slate-200 text-slate-700 font-medium">
                      {p.brand || '-'}
                    </td>

                    <td className="p-1.5 border-r border-slate-200 font-extrabold font-mono text-slate-900 text-right whitespace-nowrap tabular-nums">
                      {p.price.toLocaleString('ru-RU')} SUM
                    </td>

                    <td className="p-1.5 border-r border-slate-200 text-center">
                      <button
                        type="button"
                        disabled={isUpdatingVisibility}
                        onClick={() => handleToggleSingleProductVisibility(p)}
                        className={`px-2 py-1 rounded text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          isProdHidden
                            ? 'bg-rose-100 hover:bg-emerald-600 text-rose-800 hover:text-white'
                            : 'bg-emerald-100 hover:bg-rose-600 text-emerald-800 hover:text-white'
                        }`}
                        title={isProdHidden ? 'Qayta yoqish' : "Vaqtincha o'chirish"}
                      >
                        {isProdHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{isProdHidden ? "O'chirilgan" : 'Faol'}</span>
                      </button>
                    </td>

                    <td className="py-2 px-2 text-center relative">
                      <button
                        onClick={() => setActiveMenuId(isMenuOpen ? null : p.id)}
                        className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-2 top-8 bg-white border border-slate-200 rounded-xl shadow-2xl z-30 py-1.5 w-48 text-left font-sans text-xs space-y-0.5">
                          <button
                            onClick={() => handleOpenEditModal(p)}
                            className="w-full px-3 py-1.5 hover:bg-slate-100 flex items-center gap-2 text-slate-800 font-medium"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                            <span>Tahrirlash</span>
                          </button>
                          <button
                            onClick={() => {
                              handleToggleSingleProductVisibility(p);
                              setActiveMenuId(null);
                            }}
                            className="w-full px-3 py-1.5 hover:bg-slate-100 flex items-center gap-2 text-slate-800 font-medium"
                          >
                            {isProdHidden ? (
                              <Eye className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 text-rose-600" />
                            )}
                            <span>{isProdHidden ? 'Qayta yoqish' : "Vaqtincha o'chirish"}</span>
                          </button>
                          <button
                            onClick={() => handleDuplicateProduct(p)}
                            className="w-full px-3 py-1.5 hover:bg-slate-100 flex items-center gap-2 text-slate-800 font-medium"
                          >
                            <Copy className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Nusxalash</span>
                          </button>
                          <button
                            onClick={() => {
                              setBarcodePrintProduct(p);
                              setActiveMenuId(null);
                            }}
                            className="w-full px-3 py-1.5 hover:bg-slate-100 flex items-center gap-2 text-slate-800 font-medium"
                          >
                            <Printer className="w-3.5 h-3.5 text-emerald-600" />
                            <span>QR va Shtrix-kod Bosish</span>
                          </button>
                          <div className="border-t border-slate-100 my-1"></div>
                          <button
                            onClick={() => handleDeleteProduct(p.id)}
                            className="w-full px-3 py-1.5 hover:bg-rose-50 flex items-center gap-2 text-rose-600 font-bold"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>O&apos;chirish</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 bg-slate-50">
          {paginatedProducts.map((p) => {
            const stock = getTotalStock(p);
            const isOutOfStock = stock <= 0;
            const imgSrc = resolveMediaUrl(getAutoProductImage(p));
            const isChecked = selectedProductIds.includes(p.id);
            const isProdHidden = Boolean(p.isHidden);

            return (
              <div
                key={p.id}
                className={`border rounded-2xl p-4 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-3 relative ${
                  isProdHidden ? 'bg-rose-50/50 border-rose-200' : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="h-32 bg-slate-50 rounded-xl p-2 flex items-center justify-center border border-slate-100 relative">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSingleProductSelection(p.id)}
                      className="w-4 h-4 accent-blue-600 rounded absolute top-2 left-2 z-10 cursor-pointer"
                    />
                    {!failedImages[p.id] && imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={p.nameUz}
                        onError={() => setFailedImages((prev) => ({ ...prev, [p.id]: true }))}
                        className="h-full object-contain"
                      />
                    ) : (
                      <Package className="w-10 h-10 text-slate-300" />
                    )}
                    {isProdHidden && (
                      <span className="absolute bottom-2 left-2 bg-rose-700 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                        O&apos;chirilgan
                      </span>
                    )}
                    {isOutOfStock && (
                      <span className="absolute bottom-2 right-2 bg-slate-900 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                        Tugagan
                      </span>
                    )}
                  </div>

                  <h3 className="font-bold text-slate-900 text-xs line-clamp-2">{p.nameUz}</h3>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-1 tabular-nums">
                    <span>SKU: {p.sku || '-'}</span>
                    <span className={isOutOfStock ? 'text-rose-600 font-bold' : 'text-emerald-700 font-medium'}>
                      {isOutOfStock ? 'Omborda 0' : `Ombor: ${stock} ${p.unit || 'dona'}`}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] text-slate-400 font-medium">Sotish narxi:</div>
                    <div className="font-extrabold text-slate-900 text-sm font-mono tabular-nums">
                      {p.price.toLocaleString()} UZS
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isUpdatingVisibility}
                      onClick={() => handleToggleSingleProductVisibility(p)}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        isProdHidden
                          ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-600 hover:text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-rose-600 hover:text-white'
                      }`}
                      title={isProdHidden ? 'Qayta yoqish' : "Vaqtincha o'chirish"}
                    >
                      {isProdHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => setBarcodePrintProduct(p)}
                      className="p-1.5 bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 rounded-lg transition-colors"
                      title="QR / Shtrix-kod bosish"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleOpenEditModal(p)}
                      className="p-1.5 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-600 rounded-lg transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteProduct(p.id)}
                      className="p-1.5 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* MODAL: ADD / EDIT PRODUCT */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">
                {editingProduct ? 'Tovarni tahrirlash' : "Yangi tovar qo'shish"}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-600 block mb-1 font-semibold">Mahsulot nomi:</label>
                <input
                  type="text"
                  required
                  placeholder="Mahsulot nomi"
                  value={nameUz}
                  onChange={(e) => setNameUz(e.target.value)}
                  className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-600 block mb-1 font-semibold">Kategoriya:</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 font-medium cursor-pointer"
                  >
                    <option value="">Kategoriyasiz</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameUz}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-slate-600 block mb-1 font-semibold">Ombor qoldig&apos;i:</label>
                  <input
                    type="number"
                    min={0}
                    value={stockCount}
                    onChange={(e) => setStockCount(Number(e.target.value))}
                    className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-600 block mb-1 font-semibold">SKU:</label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-600 block mb-1 font-semibold">Shtrix-kod:</label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-600 block mb-1 font-semibold">Sotish narxi (UZS):</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="text-slate-600 block mb-1 font-semibold">Brend:</label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-600 block mb-1 font-semibold">Mahsulot rasmi (Ixtiyoriy):</label>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold px-3 py-1.5 rounded-lg border border-blue-200 flex items-center gap-1 text-xs transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Qurilmadan rasm yuklash</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result !== 'string') return;
                            const rawDataUrl = reader.result;
                            const imgEl = new Image();
                            imgEl.onload = () => {
                              const maxDim = 640;
                              const scale = Math.min(1, maxDim / Math.max(imgEl.width || 1, imgEl.height || 1));
                              const w = Math.max(1, Math.round(imgEl.width * scale));
                              const h = Math.max(1, Math.round(imgEl.height * scale));
                              const canvas = document.createElement('canvas');
                              canvas.width = w;
                              canvas.height = h;
                              const ctx = canvas.getContext('2d');
                              if (ctx) {
                                ctx.drawImage(imgEl, 0, 0, w, h);
                                const isPng = file.type === 'image/png';
                                setImage(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.85));
                              } else {
                                setImage(rawDataUrl);
                              }
                            };
                            imgEl.onerror = () => setImage(rawDataUrl);
                            imgEl.src = rawDataUrl;
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  </div>

                  <input
                    type="text"
                    placeholder="Rasm URL manzili"
                    value={image}
                    onChange={(e) => setImage(e.target.value)}
                    className="w-full bg-slate-50 text-slate-900 p-2 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 text-[11px]"
                  />

                  <div className="flex items-center gap-2 bg-slate-100 p-2 rounded-lg border border-slate-200">
                    {image.trim() ? (
                      <img
                        src={resolveMediaUrl(image)}
                        alt="Preview"
                        className="w-10 h-10 object-contain rounded bg-white border border-slate-300 p-0.5"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded bg-white border border-slate-300 flex items-center justify-center text-slate-400">
                        <Package className="w-5 h-5" />
                      </div>
                    )}
                    <div className="flex-1 text-[10px] text-slate-600">
                      {image.trim() ? 'Biriktirilgan rasm' : 'Rasm tanlanmagan'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-1.5 rounded-lg shadow-xs transition-colors"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PRINT BARCODE & QR */}
      {barcodePrintProduct && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-2xl text-center">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-600" />
                <span>QR va Shtrix-kod Chop Etish</span>
              </h3>
              <button onClick={() => setBarcodePrintProduct(null)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div id="printable-barcode" className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 space-y-2.5">
              <div className="font-bold text-slate-900 text-xs">{barcodePrintProduct.nameUz}</div>
              {barcodeQrDataUrl && (
                <img
                  src={barcodeQrDataUrl}
                  alt={barcodePrintProduct.nameUz}
                  className="w-36 h-36 mx-auto bg-white p-1.5 rounded-xl border border-slate-200"
                />
              )}
              <div className="font-mono text-xs font-semibold text-slate-700">
                {barcodePrintProduct.barcode || barcodePrintProduct.sku || barcodePrintProduct.id}
              </div>
              <div className="font-bold text-blue-600 text-xs tabular-nums">
                {barcodePrintProduct.price.toLocaleString()} UZS
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setBarcodePrintProduct(null)}
                className="px-3 py-1.5 bg-slate-100 text-slate-700 font-medium rounded-lg"
              >
                Yopish
              </button>
              <button
                onClick={() => {
                  printElementById('printable-barcode', `QR_${barcodePrintProduct.barcode || barcodePrintProduct.id}`);
                  setBarcodePrintProduct(null);
                }}
                className="px-4 py-1.5 bg-emerald-600 text-white font-bold rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Chop Etish</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Camera QR & Barcode Scanner */}
      <QrScannerModal
        open={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onDetected={handleQrSearchDetected}
        title="Mahsulot QR Skaneri"
        subtitle="Mahsulot QR kodini skanerlang — katalogdan darhol topamiz"
      />
    </div>
  );
};
