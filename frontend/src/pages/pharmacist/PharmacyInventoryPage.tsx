import React, { useState, useEffect } from 'react';
import { 
  getMedicines, 
  getMedicineLots, 
  createMedicineLot, 
  updateMedicineLot, 
  deactivateMedicineLot,
  createMedicine,
  updateMedicine,
  deactivateMedicine
} from '../../services/prescriptionService';
import { toLocalDateString } from '../../utils/date';

const PharmacyInventoryPage: React.FC = () => {
  const [medicines, setMedicines] = useState<any[]>([]);
  const [lots, setLots] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLowStockOnly, setIsLowStockOnly] = useState(false);
  const [expandedMedicineId, setExpandedMedicineId] = useState<number | null>(null);

  // Modal State for Import Lot
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedMedicineId, setSelectedMedicineId] = useState<string>('');
  const [lotNumber, setLotNumber] = useState('');
  const [manufacturingDate, setManufacturingDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [quantity, setQuantity] = useState('');
  const [importPrice, setImportPrice] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // State for Editing Lot Inline
  const [editingLotId, setEditingLotId] = useState<number | null>(null);
  const [editQuantity, setEditQuantity] = useState<number>(0);
  const [editPrice, setEditPrice] = useState<number>(0);

  // Modal State for Medicine SKU CRUD
  const [isMedModalOpen, setIsMedModalOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<any | null>(null);
  const [medName, setMedName] = useState('');
  const [medActiveIngredient, setMedActiveIngredient] = useState('');
  const [medUnit, setMedUnit] = useState('');
  const [medDescription, setMedDescription] = useState('');
  const [medSellingPrice, setMedSellingPrice] = useState<number>(0);
  const [medError, setMedError] = useState<string | null>(null);
  const [medSubmitting, setMedSubmitting] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [medsRes, lotsRes] = await Promise.all([
        getMedicines(),
        getMedicineLots()
      ]);
      setMedicines(medsRes.data || medsRes || []);
      setLots(lotsRes.data || lotsRes || []);
    } catch (err) {
      console.error("Error loading pharmacy inventory:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const getMedicineLotsList = (medicineId: number) => {
    return lots.filter((lot: any) => lot.medicineId === medicineId && lot.active !== false && lot.isActive !== 0);
  };

  const getMedicineStock = (medicineId: number) => {
    const todayStr = toLocalDateString();
    return getMedicineLotsList(medicineId)
      .filter((lot: any) => !lot.expiryDate || lot.expiryDate >= todayStr)
      .reduce((sum: number, lot: any) => sum + lot.quantity, 0);
  };

  const getExpiryLabel = (medicineId: number) => {
    const activeLots = getMedicineLotsList(medicineId);
    if (activeLots.length === 0) return "N/A";
    
    // Get earliest expiry date
    const expiries = activeLots
      .map((lot: any) => lot.expiryDate)
      .filter(Boolean)
      .sort();
      
    if (expiries.length === 0) return "Không giới hạn";
    
    const earliest = expiries[0];
    const parts = earliest.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return earliest;
  };

  const isLotNearExpiry = (expiryDateStr: string) => {
    if (!expiryDateStr) return false;
    const expiry = new Date(expiryDateStr);
    const today = new Date();
    const diffTime = expiry.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays >= 0 && diffDays <= 30;
  };

  const isLotExpired = (expiryDateStr: string) => {
    if (!expiryDateStr) return false;
    const expiry = new Date(expiryDateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return expiry < today;
  };

  // Filter medicines
  const filteredMedicines = medicines.filter((med: any) => {
    if (med.active === false || med.isActive === 0) return false;
    
    const matchesSearch = med.medicineName.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          (med.activeIngredient && med.activeIngredient.toLowerCase().includes(searchQuery.toLowerCase()));
    
    const stock = getMedicineStock(med.medicineId);
    const isLow = stock <= 50;

    if (isLowStockOnly) {
      return matchesSearch && isLow;
    }
    return matchesSearch;
  });

  const getStockStatus = (stock: number) => {
    if (stock === 0) return 'critical';
    if (stock <= 50) return 'warning';
    return 'good';
  };

  const getStockColor = (status: string) => {
    switch (status) {
      case 'good': return 'bg-emerald-500';
      case 'warning': return 'bg-amber-500';
      case 'critical': return 'bg-error';
      default: return 'bg-outline-variant';
    }
  };

  const getStockPercentage = (stock: number) => {
    // Arbitrary max cap for visual progress bar (e.g., 1000 units is 100%)
    const maxBarVal = 1000;
    return Math.min(100, Math.max(0, (stock / maxBarVal) * 100));
  };

  // Stats calculation
  const totalSKUs = medicines.filter((m: any) => m.active !== false && m.isActive !== 0).length;
  
  const lowStockCount = medicines.filter((m: any) => {
    if (m.active === false || m.isActive === 0) return false;
    return getMedicineStock(m.medicineId) <= 50;
  }).length;

  const nearExpiryCount = lots.filter((lot: any) => {
    return lot.active !== false && lot.isActive !== 0 && lot.expiryDate && isLotNearExpiry(lot.expiryDate) && lot.quantity > 0;
  }).length;

  // Handlers for Lot Import Modal
  const handleOpenImportModal = () => {
    setSelectedMedicineId(medicines[0]?.medicineId?.toString() || '');
    setLotNumber('');
    setManufacturingDate('');
    setExpiryDate('');
    setQuantity('');
    setImportPrice('');
    setFormError(null);
    setIsImportModalOpen(true);
  };

  const handleCreateLot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMedicineId || !lotNumber || !quantity || !importPrice || !expiryDate) {
      setFormError("Vui lòng điền đầy đủ các thông tin bắt buộc (*)");
      return;
    }

    const qtyNum = parseInt(quantity);
    const priceNum = parseFloat(importPrice);

    if (isNaN(qtyNum) || qtyNum < 0) {
      setFormError("Số lượng nhập phải lớn hơn hoặc bằng 0");
      return;
    }

    if (isNaN(priceNum) || priceNum < 0) {
      setFormError("Đơn giá nhập phải lớn hơn hoặc bằng 0");
      return;
    }

    if (manufacturingDate && expiryDate <= manufacturingDate) {
      setFormError("Hạn dùng phải nằm sau ngày sản xuất");
      return;
    }

    try {
      setModalSubmitting(true);
      setFormError(null);
      
      await createMedicineLot({
        medicineId: parseInt(selectedMedicineId),
        lotNumber: lotNumber.trim(),
        manufacturingDate: manufacturingDate || undefined,
        expiryDate,
        quantity: qtyNum,
        importPrice: priceNum
      });

      setIsImportModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error(err);
      const msg = err.response?.data?.message || err.message || "Không thể nhập lô thuốc. Vui lòng kiểm tra lại.";
      setFormError(msg);
    } finally {
      setModalSubmitting(false);
    }
  };

  // Inline Lot Edit handlers
  const handleStartEditLot = (lot: any) => {
    setEditingLotId(lot.medicineLotId);
    setEditQuantity(lot.quantity);
    setEditPrice(lot.importPrice);
  };

  const handleSaveEditLot = async (lot: any) => {
    try {
      await updateMedicineLot(lot.medicineLotId, {
        medicineId: lot.medicineId,
        lotNumber: lot.lotNumber,
        manufacturingDate: lot.manufacturingDate,
        expiryDate: lot.expiryDate,
        quantity: editQuantity,
        importPrice: editPrice
      });
      setEditingLotId(null);
      await loadData();
    } catch (err: any) {
      alert("Lỗi khi cập nhật lô: " + (err.response?.data?.message || err.message));
    }
  };

  const handleDeleteLot = async (lotId: number) => {
    if (!window.confirm("Bạn có chắc muốn hủy bỏ lô thuốc này khỏi kho?")) return;
    try {
      await deactivateMedicineLot(lotId);
      await loadData();
    } catch (err: any) {
      alert("Lỗi khi hủy lô thuốc: " + (err.response?.data?.message || err.message));
    }
  };

  // Handlers for Medicine SKU CRUD
  const handleOpenAddMedicineModal = () => {
    setEditingMedicine(null);
    setMedName('');
    setMedActiveIngredient('');
    setMedUnit('');
    setMedDescription('');
    setMedSellingPrice(0);
    setMedError(null);
    setIsMedModalOpen(true);
  };

  const handleOpenEditMedicineModal = (medicine: any) => {
    setEditingMedicine(medicine);
    setMedName(medicine.medicineName || '');
    setMedActiveIngredient(medicine.activeIngredient || '');
    setMedUnit(medicine.unit || '');
    setMedDescription(medicine.description || '');
    setMedSellingPrice(medicine.sellingPrice || 0);
    setMedError(null);
    setIsMedModalOpen(true);
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim() || !medUnit.trim()) {
      setMedError("Vui lòng nhập đầy đủ các thông tin bắt buộc (*)");
      return;
    }

    try {
      setMedSubmitting(true);
      setMedError(null);

      const requestData = {
        medicineName: medName.trim(),
        activeIngredient: medActiveIngredient.trim() || undefined,
        unit: medUnit.trim(),
        description: medDescription.trim() || undefined,
        sellingPrice: medSellingPrice,
      };

      if (editingMedicine) {
        await updateMedicine(editingMedicine.medicineId, requestData);
      } else {
        await createMedicine(requestData);
      }

      setIsMedModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error(err);
      const msg = err.response?.data?.message || err.message || "Đã xảy ra lỗi. Vui lòng thử lại.";
      setMedError(msg);
    } finally {
      setMedSubmitting(false);
    }
  };

  const handleDeactivateMedicine = async (medicine: any) => {
    const stock = getMedicineStock(medicine.medicineId);
    
    if (stock > 10) {
      alert(`Không thể ngừng kinh doanh thuốc "${medicine.medicineName}" vì tổng tồn kho hiện tại là ${stock} đơn vị (vượt quá mức cho phép <= 10 đơn vị)`);
      return;
    }

    if (!window.confirm(`Bạn có chắc chắn muốn ngừng kinh doanh thuốc "${medicine.medicineName}"?\nHành động này sẽ ẩn thuốc khỏi danh mục kê đơn.`)) {
      return;
    }

    try {
      await deactivateMedicine(medicine.medicineId);
      await loadData();
    } catch (err: any) {
      console.error(err);
      alert("Lỗi khi ngừng kinh doanh thuốc: " + (err.response?.data?.message || err.message));
    }
  };

  return (
    <div className="flex flex-col space-y-6 animate-fade-in pb-12">
      
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="font-display text-[2rem] font-bold text-on-surface tracking-tight leading-tight">Danh mục Dược phẩm</h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">Quản lý kho thuốc, vật tư y tế và hạn sử dụng thời gian thực</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={handleOpenAddMedicineModal}
            className="px-6 py-3 rounded-xl border border-primary text-primary font-body font-bold text-sm hover:bg-primary/5 transition-all flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
            Thêm thuốc mới
          </button>
          <button 
            onClick={handleOpenImportModal}
            className="px-6 py-3 rounded-xl bg-primary text-white font-body font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
            Nhập lô thuốc
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-surface-container-lowest rounded-[24px] p-6 shadow-ambient border border-surface-container-low flex flex-col justify-between">
          <div className="flex justify-between items-start mb-2">
            <h3 className="font-body text-xs font-bold text-on-surface-variant uppercase tracking-widest">Tổng SKU Hoạt động</h3>
            <span className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
            </span>
          </div>
          <div>
            <p className="font-display text-[2.5rem] font-bold text-on-surface leading-none">
              {loading ? "..." : totalSKUs}
            </p>
            <p className="font-body text-xs text-on-surface-variant font-medium mt-2">
              Dược phẩm khả dụng trong danh mục
            </p>
          </div>
        </div>

        <div className="bg-error-container/10 rounded-[24px] p-6 shadow-sm border border-error/20 flex flex-col justify-between">
          <div className="flex justify-between items-start mb-2">
            <h3 className="font-body text-xs font-bold text-error uppercase tracking-widest">Sắp hết hàng</h3>
            <span className="bg-error/10 text-error font-bold text-[10px] px-2 py-1 rounded uppercase tracking-widest">Cảnh báo</span>
          </div>
          <div>
            <p className="font-display text-[2.5rem] font-bold text-error leading-none">
              {loading ? "..." : lowStockCount}
            </p>
            <p className="font-body text-xs text-error font-medium mt-2">
              Tồn kho thực tế dưới 50 đơn vị
            </p>
          </div>
        </div>

        <div className="bg-amber-50 rounded-[24px] p-6 shadow-sm border border-amber-200 flex flex-col justify-between">
          <div className="flex justify-between items-start mb-2">
            <h3 className="font-body text-xs font-bold text-amber-700 uppercase tracking-widest">Sắp hết hạn</h3>
            <span className="w-8 h-8 rounded-full bg-amber-200 text-amber-700 flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </span>
          </div>
          <div>
            <p className="font-display text-[2.5rem] font-bold text-amber-700 leading-none">
              {loading ? "..." : nearExpiryCount}
            </p>
            <p className="font-body text-xs text-amber-700 font-medium mt-2">
              Các lô thuốc còn hạn sử dụng dưới 30 ngày
            </p>
          </div>
        </div>
      </div>

      {/* Filters & Table Card */}
      <div className="bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low flex flex-col overflow-hidden">
        
        {/* Filter Bar */}
        <div className="p-6 border-b border-surface-container-low flex flex-wrap gap-4 items-center justify-between bg-surface-container-lowest">
          <div className="flex flex-wrap items-center gap-4">
            {/* Search */}
            <div className="relative w-80">
              <svg className="w-5 h-5 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input 
                type="text" 
                placeholder="Tìm kiếm theo tên thuốc, hoạt chất..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-surface-container-low border border-transparent rounded-xl py-2.5 pl-11 pr-4 font-body text-sm text-on-surface focus:outline-none focus:border-primary transition-colors" 
              />
            </div>
          </div>

          <div className="flex items-center gap-6">
            <label className="flex items-center gap-3 cursor-pointer">
              <span className="font-body text-sm font-bold text-on-surface-variant">Chỉ xem tồn kho thấp</span>
              <div className="relative">
                <input 
                  type="checkbox" 
                  className="sr-only" 
                  checked={isLowStockOnly} 
                  onChange={() => setIsLowStockOnly(!isLowStockOnly)} 
                />
                <div className={`block w-10 h-6 rounded-full transition-colors ${isLowStockOnly ? 'bg-primary' : 'bg-outline-variant/50'}`}></div>
                <div className={`absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${isLowStockOnly ? 'transform translate-x-4' : ''}`}></div>
              </div>
            </label>
            <button 
              onClick={loadData}
              className="p-2.5 rounded-xl border border-outline-variant/50 text-on-surface-variant hover:bg-surface-container-low transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H17m0 0V4" /></svg>
            </button>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="py-20 flex justify-center items-center">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary"></div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-low/50">
                <tr>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Tên thuốc & Hoạt chất</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Đơn vị</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-right">Giá bán</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-56">Tồn kho khả dụng</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Hạn dùng sớm nhất</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Số lô hoạt động</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low">
                {filteredMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-on-surface-variant font-body text-sm">
                      Không có thuốc nào khớp với bộ lọc tìm kiếm.
                    </td>
                  </tr>
                ) : (
                  filteredMedicines.map((item) => {
                    const stock = getMedicineStock(item.medicineId);
                    const status = getStockStatus(stock);
                    const isExpanded = expandedMedicineId === item.medicineId;
                    const medicineLots = getMedicineLotsList(item.medicineId);

                    return (
                      <React.Fragment key={item.medicineId}>
                        <tr className="hover:bg-surface-container-lowest/80 transition-colors">
                          <td className="py-4 px-6">
                            <p className="font-display text-sm font-bold text-on-surface">{item.medicineName}</p>
                            <p className="font-body text-xs text-on-surface-variant mt-0.5">{item.activeIngredient || "Chưa cập nhật hoạt chất"}</p>
                          </td>
                          <td className="py-4 px-6">
                            <span className="bg-surface-container-low px-2.5 py-1 rounded-lg font-body text-xs font-bold text-on-surface-variant">
                              {item.unit}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right font-bold text-emerald-600">
                            {item.sellingPrice ? `${item.sellingPrice.toLocaleString('vi-VN')} đ` : "0 đ"}
                          </td>
                          <td className="py-4 px-6">
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-body text-sm font-bold text-on-surface">{stock.toLocaleString()}</span>
                            </div>
                            <div className="h-1.5 w-full bg-surface-container-low rounded-full overflow-hidden">
                              <div 
                                className={`h-full ${getStockColor(status)}`} 
                                style={{ width: `${getStockPercentage(stock)}%` }}
                              ></div>
                            </div>
                          </td>
                          <td className="py-4 px-6">
                            <span className="font-body text-sm font-bold text-on-surface">
                              {getExpiryLabel(item.medicineId)}
                            </span>
                          </td>
                          <td className="py-4 px-6">
                            <span className="font-body text-sm font-medium text-on-surface-variant">
                              {medicineLots.length} lô
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button 
                                onClick={() => handleOpenEditMedicineModal(item)}
                                className="p-2 rounded-lg hover:bg-surface-container-low text-on-surface-variant hover:text-primary transition-all"
                                title="Chỉnh sửa thông tin thuốc"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                              </button>
                              <button 
                                onClick={() => handleDeactivateMedicine(item)}
                                className="p-2 rounded-lg hover:bg-error-container/20 text-on-surface-variant hover:text-error transition-all"
                                title="Ngừng kinh doanh thuốc"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                              </button>
                              <button 
                                onClick={() => setExpandedMedicineId(isExpanded ? null : item.medicineId)}
                                className={`p-2 rounded-lg transition-all ${
                                  isExpanded 
                                    ? 'bg-primary/10 text-primary' 
                                    : 'hover:bg-surface-container-low text-on-surface-variant hover:text-primary'
                                }`}
                                title="Chi tiết lô thuốc"
                              >
                                <svg className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'transform rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                        
                        {/* Expanded details displaying lots */}
                        {isExpanded && (
                          <tr>
                            <td colSpan={7} className="bg-surface-container-low/30 px-8 py-4">
                              <div className="border border-outline-variant/30 rounded-xl overflow-hidden bg-surface-container-lowest">
                                <div className="p-4 border-b border-outline-variant/30 flex justify-between items-center">
                                  <h4 className="font-display font-bold text-sm text-primary">Các lô thuốc hiện tại của {item.medicineName}</h4>
                                  <button 
                                    onClick={() => {
                                      setSelectedMedicineId(item.medicineId.toString());
                                      setLotNumber('');
                                      setManufacturingDate('');
                                      setExpiryDate('');
                                      setQuantity('');
                                      setImportPrice('');
                                      setFormError(null);
                                      setIsImportModalOpen(true);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary font-body font-bold text-xs hover:bg-primary/20 transition-all flex items-center gap-1"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
                                    Nhập thêm lô
                                  </button>
                                </div>
                                <table className="w-full text-left font-body text-xs border-collapse">
                                  <thead className="bg-surface-container-low/50 font-bold text-on-surface-variant border-b border-outline-variant/30">
                                    <tr>
                                      <th className="py-2.5 px-4">Số Lô</th>
                                      <th className="py-2.5 px-4 text-center">Ngày Sản Xuất</th>
                                      <th className="py-2.5 px-4 text-center">Hạn Sử Dụng</th>
                                      <th className="py-2.5 px-4 text-center">Đơn Giá Nhập</th>
                                      <th className="py-2.5 px-4 text-center">Số Lượng Tồn</th>
                                      <th className="py-2.5 px-4 text-center">Thao tác</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-outline-variant/20">
                                    {medicineLots.length === 0 ? (
                                      <tr>
                                        <td colSpan={6} className="py-6 text-center text-on-surface-variant font-medium">
                                          Không có lô thuốc nào đang hoạt động.
                                        </td>
                                      </tr>
                                    ) : (
                                      medicineLots.map((lot: any) => {
                                        const isExpired = lot.expiryDate && isLotExpired(lot.expiryDate);
                                        const isNear = lot.expiryDate && isLotNearExpiry(lot.expiryDate);
                                        const isEditing = editingLotId === lot.medicineLotId;

                                        return (
                                          <tr 
                                            key={lot.medicineLotId} 
                                            className={`${
                                              isExpired 
                                                ? 'bg-error-container/10' 
                                                : isNear 
                                                  ? 'bg-amber-500/5' 
                                                  : ''
                                            } hover:bg-surface-container-low/30 transition-colors`}
                                          >
                                            <td className="py-3 px-4 font-bold text-on-surface">
                                              {lot.lotNumber}
                                              {isExpired && (
                                                <span className="ml-2 font-bold text-[9px] text-error bg-error-container/30 px-1.5 py-0.5 rounded uppercase tracking-wider">Hết hạn</span>
                                              )}
                                              {!isExpired && isNear && (
                                                <span className="ml-2 font-bold text-[9px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded uppercase tracking-wider">Cận hạn</span>
                                              )}
                                            </td>
                                            <td className="py-3 px-4 text-center text-on-surface-variant">
                                              {lot.manufacturingDate ? new Date(lot.manufacturingDate).toLocaleDateString('vi-VN') : "—"}
                                            </td>
                                            <td className="py-3 px-4 text-center">
                                              <span className={`font-bold ${isExpired ? 'text-error' : isNear ? 'text-amber-600' : 'text-on-surface'}`}>
                                                {lot.expiryDate ? new Date(lot.expiryDate).toLocaleDateString('vi-VN') : "—"}
                                              </span>
                                            </td>
                                            <td className="py-3 px-4 text-center text-on-surface">
                                              {isEditing ? (
                                                <input 
                                                  type="number"
                                                  value={editPrice}
                                                  onChange={(e) => setEditPrice(parseFloat(e.target.value) || 0)}
                                                  className="w-20 text-center bg-surface-container-low border border-outline-variant/50 rounded px-1.5 py-1 font-bold"
                                                />
                                              ) : (
                                                `${lot.importPrice.toLocaleString('vi-VN')} đ`
                                              )}
                                            </td>
                                            <td className="py-3 px-4 text-center text-on-surface">
                                              {isEditing ? (
                                                <input 
                                                  type="number"
                                                  value={editQuantity}
                                                  onChange={(e) => setEditQuantity(parseInt(e.target.value) || 0)}
                                                  className="w-16 text-center bg-surface-container-low border border-outline-variant/50 rounded px-1.5 py-1 font-bold"
                                                />
                                              ) : (
                                                <span className="font-bold">{lot.quantity.toLocaleString()}</span>
                                              )}
                                            </td>
                                            <td className="py-3 px-4 text-center flex justify-center gap-2">
                                              {isEditing ? (
                                                <>
                                                  <button 
                                                    onClick={() => handleSaveEditLot(lot)}
                                                    className="p-1 rounded text-emerald-600 hover:bg-emerald-50"
                                                    title="Lưu"
                                                  >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
                                                  </button>
                                                  <button 
                                                    onClick={() => setEditingLotId(null)}
                                                    className="p-1 rounded text-error hover:bg-error-container/20"
                                                    title="Hủy"
                                                  >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                                                  </button>
                                                </>
                                              ) : (
                                                <>
                                                  <button 
                                                    onClick={() => handleStartEditLot(lot)}
                                                    className="p-1 rounded text-on-surface-variant hover:text-primary hover:bg-surface-container-low"
                                                    title="Chỉnh sửa số lượng/đơn giá"
                                                  >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                                                  </button>
                                                  <button 
                                                    onClick={() => handleDeleteLot(lot.medicineLotId)}
                                                    className="p-1 rounded text-on-surface-variant hover:text-error hover:bg-error-container/10"
                                                    title="Hủy lô này"
                                                  >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                                  </button>
                                                </>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Info label in footer */}
        <div className="p-4 border-t border-surface-container-low flex justify-between items-center bg-surface-container-lowest/50">
          <span className="font-body text-xs text-on-surface-variant font-medium">
            Hiển thị {filteredMedicines.length} SKU của nhà thuốc.
          </span>
        </div>

      </div>

      {/* Modal Nhập Lô Thuốc (Import Lot Modal) */}
      {isImportModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-[28px] w-full max-w-lg p-6 shadow-2xl relative">
            <button 
              onClick={() => setIsImportModalOpen(false)}
              className="absolute right-6 top-6 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low p-2 rounded-full transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>

            <h3 className="font-display font-bold text-xl text-on-surface mb-2">Nhập lô thuốc mới</h3>
            <p className="font-body text-xs text-on-surface-variant mb-6">Thêm thông tin số lô, số lượng tồn kho và hạn dùng thực tế của thuốc.</p>

            {formError && (
              <div className="mb-4 bg-error-container/20 border border-error/30 rounded-xl p-3 text-xs text-error font-body font-semibold">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateLot} className="space-y-4 font-body text-sm">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Dược Phẩm *</label>
                <select 
                  value={selectedMedicineId}
                  onChange={(e) => setSelectedMedicineId(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-bold text-on-surface focus:outline-none focus:border-primary"
                >
                  {medicines.filter(m => m.active !== false && m.isActive !== 0).map(m => (
                    <option key={m.medicineId} value={m.medicineId}>{m.medicineName} ({m.unit})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Số Lô *</label>
                  <input 
                    type="text" 
                    placeholder="Ví dụ: LOT-2024-01"
                    value={lotNumber}
                    onChange={(e) => setLotNumber(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Số Lượng Nhập *</label>
                  <input 
                    type="number" 
                    placeholder="Ví dụ: 1000"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Ngày Sản Xuất</label>
                  <input 
                    type="date"
                    value={manufacturingDate}
                    onChange={(e) => setManufacturingDate(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Hạn Sử Dụng *</label>
                  <input 
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Đơn Giá Nhập (đ/đơn vị) *</label>
                <input 
                  type="number" 
                  placeholder="Ví dụ: 1200"
                  value={importPrice}
                  onChange={(e) => setImportPrice(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                />
              </div>

              <div className="pt-4 flex gap-4 justify-end">
                <button 
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-6 py-3 rounded-xl border border-outline-variant text-on-surface font-bold hover:bg-surface-container-low transition-colors"
                >
                  Hủy
                </button>
                <button 
                  type="submit"
                  disabled={modalSubmitting}
                  className="px-8 py-3 rounded-xl bg-primary text-white font-bold hover:shadow-lg transition-all flex items-center gap-2"
                >
                  {modalSubmitting ? (
                    <>
                      <div className="animate-spin rounded-full h-4 h-4 border-b-2 border-white"></div>
                      Đang xử lý...
                    </>
                  ) : (
                    <>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
                      Xác nhận nhập lô
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Thêm/Sửa Dược Phẩm (Medicine Modal) */}
      {isMedModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-[28px] w-full max-w-lg p-6 shadow-2xl relative">
            <button 
              onClick={() => setIsMedModalOpen(false)}
              className="absolute right-6 top-6 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low p-2 rounded-full transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>

            <h3 className="font-display font-bold text-xl text-on-surface mb-2">
              {editingMedicine ? "Cập nhật thông tin dược phẩm" : "Thêm dược phẩm mới"}
            </h3>
            <p className="font-body text-xs text-on-surface-variant mb-6">
              {editingMedicine ? "Chỉnh sửa tên thuốc, hoạt chất chính, đơn vị tính và mô tả." : "Thêm thuốc mới vào danh mục hệ thống để bắt đầu nhập lô."}
            </p>

            {medError && (
              <div className="mb-4 bg-error-container/20 border border-error/30 rounded-xl p-3 text-xs text-error font-body font-semibold">
                {medError}
              </div>
            )}

            <form onSubmit={handleSaveMedicine} className="space-y-4 font-body text-sm">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Tên Dược Phẩm *</label>
                <input 
                  type="text" 
                  placeholder="Ví dụ: Paracetamol 500mg"
                  value={medName}
                  onChange={(e) => setMedName(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                  maxLength={200}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Hoạt chất chính</label>
                  <input 
                    type="text" 
                    placeholder="Ví dụ: Paracetamol"
                    value={medActiveIngredient}
                    onChange={(e) => setMedActiveIngredient(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                    maxLength={200}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Đơn vị tính *</label>
                  <input 
                    type="text" 
                    placeholder="Ví dụ: Viên, Hộp, Chai"
                    value={medUnit}
                    onChange={(e) => setMedUnit(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                    maxLength={50}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Mô tả chi tiết</label>
                <textarea 
                  placeholder="Mô tả công dụng, cách dùng hoặc lưu ý..."
                  value={medDescription}
                  onChange={(e) => setMedDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary resize-none"
                  maxLength={500}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">Giá bán (VNĐ) *</label>
                <input 
                  type="number" 
                  placeholder="Ví dụ: 5000"
                  value={medSellingPrice || ''}
                  onChange={(e) => setMedSellingPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-semibold text-on-surface focus:outline-none focus:border-primary"
                  min={0}
                  required
                />
              </div>

              <div className="pt-4 flex gap-4 justify-end">
                <button 
                  type="button"
                  onClick={() => setIsMedModalOpen(false)}
                  className="px-6 py-3 rounded-xl border border-outline-variant text-on-surface font-bold hover:bg-surface-container-low transition-colors"
                >
                  Hủy
                </button>
                <button 
                  type="submit"
                  disabled={medSubmitting}
                  className="px-8 py-3 rounded-xl bg-primary text-white font-bold hover:shadow-lg transition-all flex items-center gap-2"
                >
                  {medSubmitting ? (
                    <>
                      <div className="animate-spin rounded-full h-4 h-4 border-b-2 border-white"></div>
                      Đang xử lý...
                    </>
                  ) : (
                    <>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
                      {editingMedicine ? "Lưu thay đổi" : "Thêm dược phẩm"}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};

export default PharmacyInventoryPage;
