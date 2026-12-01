import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { Product, Category, Branch } from '../../types';
import {
  fetchProducts,
  fetchCategories,
  fetchBranches,
  createProduct,
  updateProduct,
  syncSalesDoc,
  resolveMediaUrl,
} from '../../services/api';
import { getAutoProductImage, getTotalStock } from '../../utils/productUtils';
import { downloadTemplateById } from '../../utils/templateUtils';

export const ProductManagement: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);

  const [activeTab, setActiveTab] = useState<'sellable' | 'withdrawn' | 'all'>('all');
  const [showFilter, setShowFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [onlyHasBarcode, setOnlyHasBarcode] = useState(false);
  const [minPriceFilter, setMinPriceFilter] = useState<string>('');
  const [maxPriceFilter, setMaxPriceFilter] = useState<string>('');

  const [viewStyle, setViewStyle] = useState<'list' | 'grid'>('list');
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [barcodePrintProduct, setBarcodePrintProduct] = useState<Product | null>(null);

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

  const filteredProducts = products.filter((p) => {
    const matchSearch =
      !searchQuery ||
      p.nameUz.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.barcode.includes(searchQuery) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.brand && p.brand.toLowerCase().includes(searchQuery.toLowerCase()));

    let matchTab = true;
    const totalStock = getTotalStock(p);
    if (activeTab === 'sellable') matchTab = totalStock > 0;
    if (activeTab === 'withdrawn') matchTab = totalStock === 0;

    const matchCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
    const matchBrand = selectedBrand === 'all' || p.brand === selectedBrand;
    const matchBarcode = !onlyHasBarcode || (p.barcode && p.barcode !== 'None' && p.barcode.length > 3);

    const minP = minPriceFilter ? Number(minPriceFilter) : 0;
    const maxP = maxPriceFilter ? Number(maxPriceFilter) : Infinity;
    const matchPrice = p.price >= minP && p.price <= maxP;

    return matchSearch && matchTab && matchCat && matchBrand && matchBarcode && matchPrice;
  });

  const totalPages = Math.ceil(filteredProducts.length / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedProducts = filteredProducts.slice(startIndex, startIndex + pageSize);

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

      {/* 1. SUB-TABS BAR */}
      <div className="border-b border-slate-200 bg-white px-4 flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-6">
          {[
            { id: 'all', label: `Barchasi (${products.length})` },
            { id: 'sellable', label: 'Sotuvda bor' },
            { id: 'withdrawn', label: 'Qoldiq 0' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                setCurrentPage(1);
              }}
              className={`py-3 text-xs font-medium transition-all relative whitespace-nowrap ${
                activeTab === tab.id ? 'text-blue-600 font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
              {activeTab === tab.id && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></span>}
            </button>
          ))}
        </div>

        <button
          onClick={handleQuickSalesDocSync}
          disabled={isSyncing}
          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'Sinxronlanmoqda...' : 'SalesDoctor Sinxronlash'}</span>
        </button>
      </div>

      {syncMessage && (
        <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-200 text-indigo-900 font-semibold text-xs">
          {syncMessage}
        </div>
      )}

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

        <div className="relative flex-1 max-w-lg mx-auto">
          <input
            type="text"
            placeholder="Mahsulot nomi, shtrix-kod, SKU bo'yicha qidirish..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full bg-slate-50 hover:bg-slate-100/80 focus:bg-white text-slate-800 text-xs pl-3 pr-8 py-1.5 rounded-md border border-slate-200 focus:outline-none focus:border-blue-500 transition-all placeholder:text-slate-400"
          />
          <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-2" />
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
                <th className="p-1.5 font-semibold border-r border-indigo-900">Mahsulot nomi</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Shtrix-kod</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">SKU / ID</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Kategoriya</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Brend</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900 text-right">Sotish Narxi</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Birlik</th>
                <th className="p-1.5 font-semibold border-r border-indigo-900">Sana</th>
                <th className="p-1.5 w-12 text-center font-semibold">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white text-slate-800">
              {paginatedProducts.map((p) => {
                const isBarcodeSet = p.barcode && p.barcode !== 'None' && p.barcode.length > 3;
                const isMenuOpen = activeMenuId === p.id;
                const imgSrc = resolveMediaUrl(getAutoProductImage(p));

                return (
                  <tr key={p.id} className="hover:bg-blue-50/70 transition-colors even:bg-slate-50/50">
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
                          <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                            {getTotalStock(p) <= 0 ? (
                              <span className="text-[9px] bg-rose-100 text-rose-700 font-bold px-1 rounded">
                                Tugagan (0)
                              </span>
                            ) : (
                              <span className="text-[9px] bg-emerald-50 text-emerald-700 font-medium px-1 rounded">
                                Ombor: {getTotalStock(p)} {p.unit || 'dona'}
                              </span>
                            )}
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

                    <td className="p-1.5 border-r border-slate-200 font-extrabold font-mono text-slate-900 text-right whitespace-nowrap">
                      {p.price.toLocaleString('ru-RU')} SUM
                    </td>

                    <td className="p-1.5 border-r border-slate-200 text-slate-700 font-medium">
                      {p.unit || 'dona'}
                    </td>

                    <td className="p-1.5 border-r border-slate-200 text-slate-600 text-[10px]">
                      {p.createdAt ? new Date(p.createdAt).toLocaleDateString('uz-UZ') : '-'}
                    </td>

                    <td className="py-2 px-2 text-center relative">
                      <button
                        onClick={() => setActiveMenuId(isMenuOpen ? null : p.id)}
                        className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-2 top-8 bg-white border border-slate-200 rounded-xl shadow-2xl z-30 py-1.5 w-44 text-left font-sans text-xs space-y-0.5">
                          <button
                            onClick={() => handleOpenEditModal(p)}
                            className="w-full px-3 py-1.5 hover:bg-slate-100 flex items-center gap-2 text-slate-800 font-medium"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                            <span>Tahrirlash</span>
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
                            <span>Shtrix-kod Bosish</span>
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

            return (
              <div
                key={p.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-3 relative"
              >
                <div className="space-y-2">
                  <div className="h-32 bg-slate-50 rounded-xl p-2 flex items-center justify-center border border-slate-100 relative">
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
                    {p.brand && (
                      <span className="absolute top-2 right-2 bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                        {p.brand}
                      </span>
                    )}
                    {isOutOfStock && (
                      <span className="absolute top-2 left-2 bg-rose-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                        Tugagan
                      </span>
                    )}
                  </div>

                  <h3 className="font-bold text-slate-900 text-xs line-clamp-2">{p.nameUz}</h3>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-1">
                    <span>SKU: {p.sku || '-'}</span>
                    <span className={isOutOfStock ? 'text-rose-600 font-bold' : 'text-emerald-700 font-medium'}>
                      {isOutOfStock ? 'Omborda 0' : `Ombor: ${stock} ${p.unit || 'dona'}`}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-slate-400 font-medium">Sotish narxi:</div>
                    <div className="font-extrabold text-slate-900 text-sm font-mono">{p.price.toLocaleString()} UZS</div>
                  </div>

                  <div className="flex items-center gap-1">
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

      {/* MODAL: PRINT BARCODE */}
      {barcodePrintProduct && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-2xl text-center">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-600" />
                <span>Shtrix-kod Chop Etish</span>
              </h3>
              <button onClick={() => setBarcodePrintProduct(null)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div id="printable-barcode" className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 space-y-2">
              <div className="font-bold text-slate-900 text-xs">{barcodePrintProduct.nameUz}</div>
              <div className="font-mono text-lg tracking-widest font-black text-slate-900">|||| ||| ||||||| ||||</div>
              <div className="font-mono text-xs font-semibold text-slate-700">{barcodePrintProduct.barcode || '-'}</div>
              <div className="font-bold text-blue-600 text-xs">{barcodePrintProduct.price.toLocaleString()} UZS</div>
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
                  printElementById('printable-barcode', `Barcode_${barcodePrintProduct.barcode || barcodePrintProduct.id}`);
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
    </div>
  );
};
