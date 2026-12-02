import React, { useState, useEffect } from 'react';
import { printElementById } from '../../utils/printUtils';
import { exportToExcel } from '../../utils/excelUtils';
import { NakladnoyModal } from './NakladnoyModal';
import {
  Download,
  CheckCircle2,
  Clock,
  Truck,
  AlertCircle,
  Eye,
  Printer,
  Search,
  MapPin,
  Map,
  CreditCard,
  Plus,
  X,
  Send,
  Sliders,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { Order, OrderStatus, Courier, Client, Product } from '../../types';
import {
  fetchOrders,
  updateOrderStatus,
  fetchCouriers,
  fetchClients,
  fetchProducts,
  createOrder,
} from '../../services/api';

export const OrdersModule: React.FC = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<'active' | 'delivering' | 'delivered' | 'all'>('all');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [isSuperCompact, setIsSuperCompact] = useState(true);

  // Modals state
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [isBatchPaymentModalOpen, setIsBatchPaymentModalOpen] = useState(false);
  const [isBatchAssignModalOpen, setIsBatchAssignModalOpen] = useState(false);
  const [isAddOrderModalOpen, setIsAddOrderModalOpen] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState('');
  const [batchPaymentMethod, setBatchPaymentMethod] = useState<'cash' | 'card' | 'bank_transfer'>('cash');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // New order form state (strictly from real products/clients)
  const [newOrderClientId, setNewOrderClientId] = useState('');
  const [newOrderClientName, setNewOrderClientName] = useState('');
  const [newOrderPhone, setNewOrderPhone] = useState('');
  const [newOrderAddress, setNewOrderAddress] = useState('');
  const [newOrderProductId, setNewOrderProductId] = useState('');
  const [newOrderQuantity, setNewOrderQuantity] = useState(1);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);

  useEffect(() => {
    loadOrders();
  }, []);

  const showNotification = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const loadOrders = async () => {
    try {
      const [oData, cData, clData, pData] = await Promise.all([
        fetchOrders(),
        fetchCouriers().catch(() => []),
        fetchClients().catch(() => []),
        fetchProducts().catch(() => []),
      ]);
      setOrders(oData);
      setCouriers(cData);
      setClients(clData);
      setProducts(pData);
      if (cData.length > 0 && !selectedCourier) {
        setSelectedCourier(cData[0].name);
      }
      if (pData.length > 0 && !newOrderProductId) {
        setNewOrderProductId(pData[0].id);
      }
    } catch (err: any) {
      showNotification(`Xatolik: ${err?.message || "Ma'lumotlarni yuklab bo'lmadi"}`);
    }
  };

  const handleStatusChange = async (orderId: string, newStatus: OrderStatus) => {
    try {
      await updateOrderStatus(orderId, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, orderStatus: newStatus } : o)));
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder({ ...selectedOrder, orderStatus: newStatus });
      }
      showNotification(`Buyurtma #${orderId} holati o'zgartirildi`);
    } catch (err: any) {
      showNotification(`Xatolik: ${err?.message || "Holatni o'zgartirib bo'lmadi"}`);
    }
  };

  const toggleSelectAll = () => {
    if (selectedOrderIds.length === filteredOrders.length) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(filteredOrders.map((o) => o.id));
    }
  };

  const toggleSelectRow = (id: string) => {
    if (selectedOrderIds.includes(id)) {
      setSelectedOrderIds(selectedOrderIds.filter((item) => item !== id));
    } else {
      setSelectedOrderIds([...selectedOrderIds, id]);
    }
  };

  const handleApplyBatchPayment = async () => {
    setOrders((prev) =>
      prev.map((o) => (selectedOrderIds.includes(o.id) ? { ...o, paymentStatus: 'paid' } : o))
    );
    showNotification(`${selectedOrderIds.length} ta buyurtma to'langan deb belgilandi`);
    setIsBatchPaymentModalOpen(false);
    setSelectedOrderIds([]);
  };

  const handleApplyBatchCourier = async () => {
    if (!selectedCourier) {
      showNotification('Kuryerni tanlang');
      return;
    }
    try {
      await Promise.all(selectedOrderIds.map((id) => updateOrderStatus(id, 'in_delivery')));
      setOrders((prev) =>
        prev.map((o) =>
          selectedOrderIds.includes(o.id)
            ? { ...o, courierName: selectedCourier, orderStatus: 'in_delivery' }
            : o
        )
      );
      showNotification(`${selectedOrderIds.length} ta buyurtma "${selectedCourier}" ga biriktirildi`);
      setIsBatchAssignModalOpen(false);
      setSelectedOrderIds([]);
    } catch (err: any) {
      showNotification(`Xatolik: ${err?.message || "Kuryerga topshirib bo'lmadi"}`);
    }
  };

  const handleAddOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenProduct = products.find((p) => p.id === newOrderProductId);
    if (!chosenProduct) {
      showNotification('Avval SalesDoctor dan mahsulotlarni sinxronlang yoki mahsulot tanlang');
      return;
    }
    const chosenClient = clients.find((c) => c.id === newOrderClientId);
    const customerName = chosenClient?.companyName || newOrderClientName.trim();
    const customerPhone = chosenClient?.phone || newOrderPhone.trim();
    const address = chosenClient?.address || newOrderAddress.trim();

    if (!customerName || !customerPhone) {
      showNotification("Mijoz nomi va telefon raqamini kiriting");
      return;
    }

    setIsSubmittingOrder(true);
    try {
      const qty = Math.max(1, Number(newOrderQuantity) || 1);
      const unitPrice = chosenProduct.discountPrice || chosenProduct.price;
      const lineTotal = unitPrice * qty;

      const created = await createOrder({
        clientId: chosenClient?.id,
        customerName,
        customerPhone,
        deliveryAddress: { address: address || '-' },
        items: [
          {
            productId: chosenProduct.id,
            productName: chosenProduct.nameUz,
            barcode: chosenProduct.barcode || '',
            quantity: qty,
            unitPrice,
            totalPrice: lineTotal,
            image: chosenProduct.image || '',
          },
        ],
        subtotal: lineTotal,
        discountTotal: 0,
        cashbackUsed: 0,
        deliveryFee: 0,
        finalTotal: lineTotal,
        paymentMethod: 'cash',
        deliveryType: 'express',
      });
      setOrders((prev) => [created, ...prev]);
      setIsAddOrderModalOpen(false);
      setNewOrderClientName('');
      setNewOrderPhone('');
      setNewOrderAddress('');
      setNewOrderQuantity(1);
      showNotification(`Yangi buyurtma #${created.orderNumber} yaratildi!`);
    } catch (err: any) {
      showNotification(`Xatolik: ${err?.message || "Buyurtma yaratib bo'lmadi"}`);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleExportExcelNakladnoy = (order: Order) => {
    exportToExcel({
      filename: `Nakladnoy_${order.orderNumber}`,
      title: `NDGROUP — ULGURJI NAKLADNOY #${order.orderNumber}`,
      subtitle: `Mijoz: ${order.customerName} (${order.customerPhone}) | Manzil: ${order.deliveryAddress?.address || '-'} | Agent: ${order.agentName || '-'}`,
      columns: [
        { header: '№', key: 'index', align: 'center' },
        { header: 'Shtrixkod', key: 'barcode', align: 'center' },
        { header: 'Mahsulot Nomi', key: 'productName', align: 'left' },
        { header: 'Miqdori', key: 'quantity', align: 'center' },
        { header: 'Birlik Narxi (UZS)', key: 'unitPrice', align: 'right' },
        { header: 'Jami Summa (UZS)', key: 'totalPrice', align: 'right' },
      ],
      data: order.items.map((it, idx) => ({
        index: idx + 1,
        barcode: it.barcode,
        productName: it.productName,
        quantity: it.quantity,
        unitPrice: it.unitPrice.toLocaleString('uz-UZ'),
        totalPrice: it.totalPrice.toLocaleString('uz-UZ'),
      })),
      summary: {
        productName: "JAMI TO'LANADIGAN SUMMA:",
        totalPrice: order.finalTotal.toLocaleString('uz-UZ') + ' UZS',
      },
    });
  };

  const handleExportOrdersListExcel = () => {
    exportToExcel({
      filename: `buyurtmalar_royxati_${Date.now()}`,
      title: "NDGROUP — Buyurtmalar Ro'yxati Hisoboti",
      subtitle: `Filtr bo'yicha jami: ${filteredOrders.length} ta buyurtma`,
      columns: [
        { header: '№ Buyurtma', key: 'orderNumber', align: 'center' },
        { header: 'Mijoz Nomi', key: 'customerName', align: 'left' },
        { header: 'Telefon', key: 'phone', align: 'center' },
        { header: 'Agent', key: 'agentName', align: 'left' },
        { header: 'Buyurtma Holati', key: 'statusLabel', align: 'center' },
        { header: "To'lov Usuli", key: 'paymentMethod', align: 'center' },
        { header: 'Jami Summa (UZS)', key: 'finalTotal', align: 'right' },
        { header: 'Yaratilgan Vaqt', key: 'createdAt', align: 'center' },
      ],
      data: filteredOrders.map((o) => ({
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        phone: o.customerPhone,
        agentName: o.agentName || '-',
        statusLabel:
          o.orderStatus === 'delivered'
            ? 'Yetkazildi'
            : o.orderStatus === 'in_delivery'
            ? "Yo'lda"
            : o.orderStatus === 'cancelled'
            ? 'Bekor qilindi'
            : 'Kutilmoqda',
        paymentMethod:
          o.paymentMethod === 'cash' ? 'Naqd' : o.paymentMethod === 'bank_transfer' ? 'Perexod' : o.paymentMethod,
        finalTotal: o.finalTotal.toLocaleString('uz-UZ'),
        createdAt: new Date(o.createdAt).toLocaleString('uz-UZ'),
      })),
      summary: {
        customerName: 'JAMI SUMMA:',
        finalTotal: filteredOrders.reduce((sum, o) => sum + o.finalTotal, 0).toLocaleString('uz-UZ') + ' UZS',
      },
    });
  };

  const filteredOrders = orders.filter((o) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q) ||
      (o.agentName && o.agentName.toLowerCase().includes(q));

    let matchesTab = true;
    if (statusTab === 'active') matchesTab = o.orderStatus === 'pending' || o.orderStatus === 'assembling';
    if (statusTab === 'delivering') matchesTab = o.orderStatus === 'in_delivery';
    if (statusTab === 'delivered') matchesTab = o.orderStatus === 'delivered';

    return matchesSearch && matchesTab;
  });

  // Real counts (no fake hardcoded numbers)
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayOrdersCount = orders.filter((o) => (o.createdAt || '').slice(0, 10) === todayStr).length;
  const pendingCount = orders.filter((o) => o.orderStatus === 'pending').length;
  const assemblingCount = orders.filter((o) => o.orderStatus === 'assembling').length;
  const inDeliveryCount = orders.filter((o) => o.orderStatus === 'in_delivery').length;

  const totalSum = filteredOrders.reduce((acc, curr) => acc + curr.finalTotal, 0);
  const totalSelectedSum = orders
    .filter((o) => selectedOrderIds.includes(o.id))
    .reduce((acc, curr) => acc + curr.finalTotal, 0);

  return (
    <div className="space-y-2 text-xs font-sans select-none">
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white px-3.5 py-2 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. TOP CONTROL & REAL BADGES BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-slate-800 font-bold text-xs">
            <span className="text-slate-900 font-extrabold text-sm">Buyurtmalar</span>
          </div>

          <div className="flex items-center gap-1.5 ml-2">
            <span className="bg-blue-600 text-white font-extrabold px-2 py-0.5 rounded text-[11px] flex items-center gap-1 shadow-2xs">
              <AlertCircle className="w-3 h-3" />
              <span>Bugun: {todayOrdersCount}</span>
            </span>

            <span
              className="bg-rose-500 text-white font-black px-1.5 py-0.5 rounded text-[11px] flex items-center gap-0.5"
              title="Yangi buyurtmalar"
            >
              <span>{pendingCount}</span>
              <AlertTriangle className="w-3 h-3" />
            </span>

            <span
              className="bg-amber-500 text-white font-black px-1.5 py-0.5 rounded text-[11px] flex items-center gap-0.5"
              title="Yig'ilmoqda"
            >
              <Clock className="w-3 h-3" />
              <span>{assemblingCount}</span>
            </span>

            <span
              className="bg-indigo-600 text-white font-black px-1.5 py-0.5 rounded text-[11px] flex items-center gap-0.5"
              title="Yo'lda"
            >
              <Truck className="w-3 h-3" />
              <span>{inDeliveryCount}</span>
            </span>
          </div>
        </div>

        {/* Right Primary Action Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setIsMapModalOpen(true)}
            className="bg-[#3b82f6] hover:bg-blue-600 text-white font-medium text-[11px] px-2.5 py-1 rounded transition-colors flex items-center gap-1 shadow-2xs"
          >
            <Map className="w-3 h-3" />
            <span>Buyurtmalar manzili</span>
          </button>

          <button
            onClick={() => {
              if (selectedOrderIds.length === 0) {
                showNotification('Iltimos, avval jadvaldan kamida 1 ta buyurtmani belgilang!');
                return;
              }
              setIsBatchPaymentModalOpen(true);
            }}
            className="bg-[#3b82f6] hover:bg-blue-600 text-white font-medium text-[11px] px-2.5 py-1 rounded transition-colors flex items-center gap-1 shadow-2xs"
          >
            <CreditCard className="w-3 h-3" />
            <span>To&apos;lov {selectedOrderIds.length > 0 && `(${selectedOrderIds.length})`}</span>
          </button>

          <button
            onClick={() => setIsAddOrderModalOpen(true)}
            className="bg-[#22c55e] hover:bg-green-600 text-white font-bold text-[11px] px-3 py-1 rounded transition-colors flex items-center gap-1 shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yangi Buyurtma</span>
          </button>
        </div>
      </div>

      {/* 2. STATUS TABS BAR */}
      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
        {[
          { id: 'all', label: `Barchasi (${orders.length})` },
          { id: 'active', label: `Faol (${pendingCount + assemblingCount})` },
          { id: 'delivering', label: `Yo'lda (${inDeliveryCount})` },
          { id: 'delivered', label: `Yetkazildi (${orders.filter((o) => o.orderStatus === 'delivered').length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setStatusTab(tab.id as any)}
            className={`px-3 py-1 rounded-md text-[11px] font-bold transition-all ${
              statusTab === tab.id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3. SUMMARY BLUE BANNER */}
      <div className="bg-[#3b82f6] text-white px-3 py-1 rounded-md flex flex-wrap items-center justify-between font-bold text-[11px] tracking-tight shadow-xs">
        <div>
          <span>Buyurtmalar soni: </span>
          <span className="font-extrabold">{filteredOrders.length} ta</span>
        </div>

        <div>
          <span>Jami Summa: </span>
          <span className="font-extrabold">{totalSum.toLocaleString('ru-RU')} SUM</span>
        </div>
      </div>

      {/* 4. TOOLBAR & CONTROLS BAR */}
      <div className="bg-slate-200/70 p-1.5 rounded-lg border border-slate-300 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2 top-1.5 text-slate-400" />
            <input
              type="text"
              placeholder="Qidiruv (#raqam, mijoz, telefon)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white border border-slate-300 text-slate-900 pl-7 pr-2 py-1 rounded text-[11px] focus:outline-none focus:border-blue-500 font-medium placeholder:text-slate-400"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-600 text-[11px] font-medium">
            {filteredOrders.length} / {orders.length}
          </span>

          <div className="h-4 w-px bg-slate-300 mx-0.5"></div>

          <button
            onClick={() => setIsSuperCompact(!isSuperCompact)}
            className={`p-1 rounded border transition-colors ${
              isSuperCompact
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
            }`}
            title="Ixcham ko'rinish"
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={loadOrders}
            className="p-1 bg-white border border-slate-300 rounded text-slate-600 hover:bg-slate-100"
            title="Yangilash"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => printElementById('orders-table-container', "Buyurtmalar Ro'yxati")}
            className="p-1 bg-white border border-slate-300 rounded text-slate-600 hover:bg-slate-100"
            title="Chop etish"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleExportOrdersListExcel}
            className="p-1 bg-white border border-slate-300 rounded text-slate-600 hover:bg-slate-100"
            title="Excel eksport"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => {
              if (selectedOrderIds.length === 0) {
                showNotification('Kuryerga biriktirish uchun buyurtmalarni belgilang!');
                return;
              }
              setIsBatchAssignModalOpen(true);
            }}
            className="bg-[#22c55e] hover:bg-green-600 text-white font-bold text-[11px] px-2.5 py-1 rounded flex items-center gap-1 shadow-2xs"
          >
            <Send className="w-3 h-3" />
            <span>Kuryerga</span>
          </button>
        </div>
      </div>

      {/* Batch Selection Bar */}
      {selectedOrderIds.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 p-2 rounded-lg flex items-center justify-between text-[11px] text-amber-900 font-medium">
          <div className="flex items-center gap-2">
            <span className="font-bold bg-amber-200 px-2 py-0.5 rounded text-amber-900 font-mono">
              {selectedOrderIds.length} ta tanlandi
            </span>
            <span>Jami Summa:</span>
            <span className="font-black text-rose-700 text-xs">{totalSelectedSum.toLocaleString('ru-RU')} SUM</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsBatchPaymentModalOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded font-bold text-[11px] flex items-center gap-1"
            >
              <CreditCard className="w-3 h-3" />
              <span>To&apos;lov Qabul Qilish</span>
            </button>

            <button
              onClick={() => setIsBatchAssignModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 rounded font-bold text-[11px] flex items-center gap-1"
            >
              <Send className="w-3 h-3" />
              <span>Kuryerga Topshirish</span>
            </button>

            <button onClick={() => setSelectedOrderIds([])} className="text-slate-500 hover:text-slate-900 underline ml-2">
              Bekor qilish
            </button>
          </div>
        </div>
      )}

      {/* 5. ORDERS TABLE */}
      <div id="orders-table-container" className="bg-white border border-slate-300 rounded-lg overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead className="bg-[#24275f] text-white font-semibold border-b border-slate-400">
              <tr>
                <th className="p-1.5 text-center w-8 border-r border-indigo-900">
                  <input
                    type="checkbox"
                    checked={filteredOrders.length > 0 && selectedOrderIds.length === filteredOrders.length}
                    onChange={toggleSelectAll}
                    className="rounded cursor-pointer accent-blue-500 w-3.5 h-3.5"
                  />
                </th>
                <th className="p-1.5 border-r border-indigo-900 w-16 text-center font-mono">№</th>
                <th className="p-1.5 border-r border-indigo-900">Mijoz / Do&apos;kon</th>
                <th className="p-1.5 border-r border-indigo-900">Telefon / Manzil</th>
                <th className="p-1.5 border-r border-indigo-900">Yaratilgan Vaqt</th>
                <th className="p-1.5 border-r border-indigo-900">Kuryer</th>
                <th className="p-1.5 border-r border-indigo-900">SalesDoctor ID</th>
                <th className="p-1.5 border-r border-indigo-900 text-right">Summa</th>
                <th className="p-1.5 text-center">Holat</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 font-medium text-slate-800">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    Hozircha buyurtmalar mavjud emas
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const isSelected = selectedOrderIds.includes(ord.id);

                  return (
                    <tr
                      key={ord.id}
                      className={`hover:bg-blue-50/70 transition-colors ${
                        isSelected ? 'bg-blue-100/60 font-semibold' : 'even:bg-slate-50/50'
                      }`}
                    >
                      <td className="p-1 text-center border-r border-slate-200">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(ord.id)}
                          className="rounded cursor-pointer accent-blue-600 w-3.5 h-3.5"
                        />
                      </td>

                      <td
                        onClick={() => setSelectedOrder(ord)}
                        className="p-1 text-center border-r border-slate-200 font-mono text-slate-800 hover:text-blue-600 cursor-pointer font-bold"
                      >
                        {ord.orderNumber}
                      </td>

                      <td onClick={() => setSelectedOrder(ord)} className="p-1 border-r border-slate-200 cursor-pointer">
                        <div className="font-bold text-slate-900 hover:text-blue-600 line-clamp-1">{ord.customerName}</div>
                        {ord.agentName && (
                          <div className="text-[10px] text-blue-600 font-normal line-clamp-1">Agent: {ord.agentName}</div>
                        )}
                      </td>

                      <td className="p-1 border-r border-slate-200">
                        <div className="font-mono text-slate-800">{ord.customerPhone}</div>
                        <div className="text-[10px] text-slate-500 line-clamp-1">{ord.deliveryAddress?.address || '-'}</div>
                        {Number.isFinite(ord.deliveryAddress?.lat) && Number.isFinite(ord.deliveryAddress?.lng) && (
                          <a
                            href={`https://maps.google.com/?q=${ord.deliveryAddress.lat},${ord.deliveryAddress.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-[9.5px] font-bold text-blue-600 hover:underline mt-0.5"
                          >
                            <MapPin className="w-2.5 h-2.5" />
                            <span>GPS Xarita</span>
                          </a>
                        )}
                      </td>

                      <td className="p-1 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                        {new Date(ord.createdAt).toLocaleString('uz-UZ', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>

                      <td className="p-1 border-r border-slate-200">
                        <span className={ord.courierName ? 'text-blue-700 font-semibold' : 'text-slate-400'}>
                          {ord.courierName || 'Biriktirilmagan'}
                        </span>
                      </td>

                      <td className="p-1 border-r border-slate-200 font-mono text-[10px]">
                        {ord.salesDocOrderId ? (
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded">
                            SD #{ord.salesDocOrderId}
                          </span>
                        ) : ord.salesDocSyncError ? (
                          <span className="text-rose-600" title={ord.salesDocSyncError}>
                            Xato
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="p-1 border-r border-slate-200 text-right font-bold text-slate-900 whitespace-nowrap">
                        {ord.finalTotal.toLocaleString('ru-RU')} SUM
                      </td>

                      <td className="p-1 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1">
                          <select
                            value={ord.orderStatus}
                            onChange={(e) => handleStatusChange(ord.id, e.target.value as OrderStatus)}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border focus:outline-none cursor-pointer ${
                              ord.orderStatus === 'delivered'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : ord.orderStatus === 'in_delivery'
                                ? 'bg-blue-100 text-blue-800 border-blue-300'
                                : ord.orderStatus === 'assembling'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : ord.orderStatus === 'cancelled'
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : 'bg-slate-100 text-slate-800 border-slate-300'
                            }`}
                          >
                            <option value="pending">Yangi</option>
                            <option value="assembling">Yig&apos;ilmoqda</option>
                            <option value="in_delivery">Yo&apos;lda</option>
                            <option value="delivered">Yetkazildi</option>
                            <option value="cancelled">Bekor qilindi</option>
                          </select>

                          <button
                            onClick={() => setSelectedOrder(ord)}
                            className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-300"
                            title="Nakladnoyni ko'rish"
                          >
                            <Eye className="w-3 h-3" />
                          </button>

                          <button
                            onClick={() => handleExportExcelNakladnoy(ord)}
                            className="p-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded border border-emerald-300"
                            title="Excel nakladnoy yuklab olish"
                          >
                            <Download className="w-3 h-3" />
                          </button>

                          <button
                            onClick={() => {
                              setSelectedOrder(ord);
                              setTimeout(
                                () => printElementById('printable-nakladnoy-document', `Nakladnoy_${ord.orderNumber}`),
                                250
                              );
                            }}
                            className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-300"
                            title="Chop etish"
                          >
                            <Printer className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: ADDRESS LIST MODAL */}
      {isMapModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="bg-[#24275f] text-white p-3 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Map className="w-4 h-4 text-sky-400" />
                <span>Namdistribution group (NDGROUP) — Buyurtma Manzillari ({filteredOrders.length})</span>
              </div>
              <button onClick={() => setIsMapModalOpen(false)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2">
              {filteredOrders.length === 0 ? (
                <div className="text-center text-slate-500 py-8">Buyurtmalar mavjud emas</div>
              ) : (
                filteredOrders.map((o) => (
                  <div
                    key={o.id}
                    onClick={() => {
                      setSelectedOrder(o);
                      setIsMapModalOpen(false);
                    }}
                    className="p-3 rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50 cursor-pointer space-y-1 transition-colors"
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span className="text-blue-700">#{o.orderNumber} — {o.customerName}</span>
                      <span className="text-slate-900">{o.finalTotal.toLocaleString()} UZS</span>
                    </div>
                    <div className="text-[11px] text-slate-600 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>{o.deliveryAddress?.address || 'Manzil ko‘rsatilmagan'}</span>
                      </span>
                      {Number.isFinite(o.deliveryAddress?.lat) && Number.isFinite(o.deliveryAddress?.lng) && (
                        <a
                          href={`https://maps.google.com/?q=${o.deliveryAddress.lat},${o.deliveryAddress.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-[10px] font-bold text-blue-600 hover:underline shrink-0"
                        >
                          Google Maps →
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: BATCH PAYMENT */}
      {isBatchPaymentModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>To&apos;lov Qabul Qilish</span>
              </h3>
              <button onClick={() => setIsBatchPaymentModalOpen(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl space-y-1">
              <div className="text-slate-600 font-medium">Tanlangan Buyurtmalar:</div>
              <div className="text-lg font-black text-emerald-800">{selectedOrderIds.length} ta</div>
              <div className="text-slate-600 font-medium pt-1">Umumiy Summa:</div>
              <div className="text-xl font-black text-rose-700">{totalSelectedSum.toLocaleString('ru-RU')} SUM</div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'cash', label: 'Naqd' },
                { id: 'card', label: 'Karta' },
                { id: 'bank_transfer', label: 'Perexod' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setBatchPaymentMethod(m.id as any)}
                  className={`py-2 rounded-xl font-bold border transition-colors ${
                    batchPaymentMethod === m.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setIsBatchPaymentModalOpen(false)}
                className="px-4 py-2 bg-slate-200 text-slate-800 font-bold rounded-xl"
              >
                Bekor qilish
              </button>
              <button
                onClick={handleApplyBatchPayment}
                className="px-5 py-2 bg-emerald-600 text-white font-bold rounded-xl shadow-md hover:bg-emerald-700"
              >
                Tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: BATCH COURIER ASSIGN */}
      {isBatchAssignModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-blue-600" />
                <span>Kuryerga Topshirish</span>
              </h3>
              <button onClick={() => setIsBatchAssignModalOpen(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-blue-50 border border-blue-200 p-3 rounded-xl">
              <div className="text-slate-700 font-medium">Tanlangan buyurtmalar soni:</div>
              <div className="text-lg font-black text-blue-900">{selectedOrderIds.length} ta</div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">Mas&apos;ul Kuryer:</label>
              {couriers.length === 0 ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-600">
                  Hozircha kuryerlar ro&apos;yxati bo&apos;sh. Xodimlar bo&apos;limidan kuryer qo&apos;shing.
                </div>
              ) : (
                <select
                  value={selectedCourier}
                  onChange={(e) => setSelectedCourier(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-bold text-slate-800"
                >
                  {couriers.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name} ({c.phone})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setIsBatchAssignModalOpen(false)}
                className="px-4 py-2 bg-slate-200 text-slate-800 font-bold rounded-xl"
              >
                Bekor qilish
              </button>
              <button
                onClick={handleApplyBatchCourier}
                disabled={couriers.length === 0}
                className="px-5 py-2 bg-blue-600 disabled:opacity-50 text-white font-bold rounded-xl shadow-md hover:bg-blue-700"
              >
                Topshirish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: ADD NEW ORDER (Real Products & Clients only) */}
      {isAddOrderModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-lg w-full space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-green-600" />
                <span>Yangi Mijoz Buyurtmasi Kiritish</span>
              </h3>
              <button onClick={() => setIsAddOrderModalOpen(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            {products.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 font-medium">
                Hali mahsulotlar mavjud emas. Avval SalesDoctor bo&apos;limi orqali mahsulotlarni sinxronlang.
              </div>
            ) : (
              <form onSubmit={handleAddOrder} className="space-y-3">
                {clients.length > 0 && (
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Bazadagi Mijoz (Ixtiyoriy):</label>
                    <select
                      value={newOrderClientId}
                      onChange={(e) => setNewOrderClientId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-medium"
                    >
                      <option value="">-- Qo&apos;lda kiritish --</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} ({c.phone})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {!newOrderClientId && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Do&apos;kon / Mijoz Nomi:</label>
                      <input
                        type="text"
                        required
                        placeholder="Do'kon nomi"
                        value={newOrderClientName}
                        onChange={(e) => setNewOrderClientName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Telefon:</label>
                      <input
                        type="text"
                        required
                        placeholder="+998 90 ..."
                        value={newOrderPhone}
                        onChange={(e) => setNewOrderPhone(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-mono"
                      />
                    </div>
                  </div>
                )}

                {!newOrderClientId && (
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Manzil:</label>
                    <input
                      type="text"
                      placeholder="Yetkazib berish manzili"
                      value={newOrderAddress}
                      onChange={(e) => setNewOrderAddress(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-medium"
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-slate-700 font-bold mb-1">Mahsulot:</label>
                    <select
                      value={newOrderProductId}
                      onChange={(e) => setNewOrderProductId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-medium"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nameUz} ({p.price.toLocaleString()} UZS)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Soni:</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={newOrderQuantity}
                      onChange={(e) => setNewOrderQuantity(Number(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddOrderModalOpen(false)}
                    className="px-4 py-2 bg-slate-200 text-slate-800 font-bold rounded-xl"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingOrder}
                    className="px-5 py-2 bg-green-600 text-white font-bold rounded-xl shadow-md hover:bg-green-700"
                  >
                    {isSubmittingOrder ? 'Saqlanmoqda...' : 'Yaratish'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL 5: DETAILED ORDER NAKLADNOY */}
      {selectedOrder && (
        <NakladnoyModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onStatusChange={handleStatusChange}
        />
      )}
    </div>
  );
};
