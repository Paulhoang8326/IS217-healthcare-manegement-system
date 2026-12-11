import React, { useState, useEffect } from 'react';
import { 
  getMedicines, 
  getMedicineLots, 
  deactivateMedicineLot 
} from '../../services/prescriptionService';
import { toast } from 'react-hot-toast';

const MedicineImportHistoryPage: React.FC = () => {
  const [medicines, setMedicines] = useState<any[]>([]);
  const [lots, setLots] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [expiryFilter, setExpiryFilter] = useState<'all' | 'normal' | 'near_expiry' | 'expired'>('all');

  const loadData = async () => {
    try {
      setLoading(true);
      const [medsRes, lotsRes] = await Promise.all([
        getMedicines(),
        getMedicineLots()
      ]);
      setMedicines(medsRes.data || medsRes || []);
      
      // Ensure lots is an array and check active/isActive
      const lotsData = lotsRes.data || lotsRes || [];
      // Only keep active lots as backend getAllMedicineLots filters active=1
      setLots(lotsData);
    } catch (err: any) {
      console.error("Error loading import history:", err);
      toast.error("Không thể tải lịch sử nhập thuốc. Vui lòng kiểm tra lại kết nối.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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

  // Stats calculation
  const totalLots = lots.length;
  
  const nearExpiryCount = lots.filter((lot) => {
    return lot.expiryDate && isLotNearExpiry(lot.expiryDate) && lot.quantity > 0;
  }).length;

  const expiredCount = lots.filter((lot) => {
    return lot.expiryDate && isLotExpired(lot.expiryDate);
  }).length;

  // Filter lots
  const filteredLots = lots.filter((lot: any) => {
    // Cross-reference medicine details if needed
    const med = medicines.find((m: any) => m.medicineId === lot.medicineId);
    const medicineName = lot.medicineName || med?.medicineName || '';
    const activeIngredient = med?.activeIngredient || '';
    const lotNum = lot.lotNumber || '';

    // 1. Matches Search query
    const matchesSearch = medicineName.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          activeIngredient.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          lotNum.toLowerCase().includes(searchQuery.toLowerCase());

    // 2. Matches Expiry filter
    let matchesExpiry = true;
    const isExpired = isLotExpired(lot.expiryDate);
    const isNear = isLotNearExpiry(lot.expiryDate);

    if (expiryFilter === 'expired') {
      matchesExpiry = isExpired;
    } else if (expiryFilter === 'near_expiry') {
      matchesExpiry = isNear && !isExpired;
    } else if (expiryFilter === 'normal') {
      matchesExpiry = !isExpired && !isNear;
    }

    return matchesSearch && matchesExpiry;
  });

  const handleDeleteLot = async (lotId: number, lotNumber: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy bỏ lô thuốc "${lotNumber}" ra khỏi kho?\nHành động này sẽ ẩn lô thuốc khỏi danh mục quản lý và không thể hoàn tác.`)) {
      return;
    }
    
    try {
      await deactivateMedicineLot(lotId);
      toast.success(`Đã hủy bỏ lô thuốc "${lotNumber}" thành công!`);
      await loadData();
    } catch (err: any) {
      console.error(err);
      toast.error(`Lỗi khi hủy lô thuốc: ${err.response?.data?.message || err.message}`);
    }
  };

  return (
    <div className="flex flex-col space-y-6 animate-fade-in pb-12">
      
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="font-display text-[2rem] font-bold text-on-surface tracking-tight leading-tight">Lịch sử Nhập thuốc</h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">Xem, lọc và quản lý danh sách các lô dược phẩm đã nhập kho</p>
        </div>
        <div>
          <button 
            onClick={loadData}
            className="px-5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-on-surface font-body font-bold text-sm hover:bg-surface-container-high transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H17m0 0V4" /></svg>
            Tải lại dữ liệu
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Total lots */}
        <div className="bg-surface-container-lowest rounded-[24px] p-6 shadow-ambient border border-surface-container-low flex flex-col justify-between">
          <div className="flex justify-between items-start mb-2">
            <h3 className="font-body text-xs font-bold text-on-surface-variant uppercase tracking-widest">Tổng số lô nhập</h3>
            <span className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
            </span>
          </div>
          <div>
            <p className="font-display text-[2.2rem] font-bold text-on-surface leading-none">
              {loading ? "..." : totalLots}
            </p>
            <p className="font-body text-xs text-on-surface-variant font-medium mt-2">
              Các lô thuốc hiện có trong kho
            </p>
          </div>
        </div>

        {/* Near Expiry */}
        <div className={`rounded-[24px] p-6 shadow-sm border flex flex-col justify-between ${nearExpiryCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-surface-container-lowest border-surface-container-low'}`}>
          <div className="flex justify-between items-start mb-2">
            <h3 className={`font-body text-xs font-bold uppercase tracking-widest ${nearExpiryCount > 0 ? 'text-amber-700' : 'text-on-surface-variant'}`}>Lô cận hạn dùng</h3>
            <span className={`w-8 h-8 rounded-full flex items-center justify-center ${nearExpiryCount > 0 ? 'bg-amber-200 text-amber-700' : 'bg-amber-100/50 text-amber-600'}`}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </span>
          </div>
          <div>
            <p className={`font-display text-[2.2rem] font-bold leading-none ${nearExpiryCount > 0 ? 'text-amber-700' : 'text-on-surface'}`}>
              {loading ? "..." : nearExpiryCount}
            </p>
            <p className={`font-body text-xs font-medium mt-2 ${nearExpiryCount > 0 ? 'text-amber-600' : 'text-on-surface-variant'}`}>
              Hạn dùng còn lại dưới 30 ngày
            </p>
          </div>
        </div>

        {/* Expired */}
        <div className={`rounded-[24px] p-6 shadow-sm border flex flex-col justify-between ${expiredCount > 0 ? 'bg-error-container/10 border-error/20' : 'bg-surface-container-lowest border-surface-container-low'}`}>
          <div className="flex justify-between items-start mb-2">
            <h3 className={`font-body text-xs font-bold uppercase tracking-widest ${expiredCount > 0 ? 'text-error' : 'text-on-surface-variant'}`}>Lô đã hết hạn</h3>
            <span className={`w-8 h-8 rounded-full flex items-center justify-center ${expiredCount > 0 ? 'bg-error/10 text-error' : 'bg-error-container/30 text-error-variant'}`}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </span>
          </div>
          <div>
            <p className={`font-display text-[2.2rem] font-bold leading-none ${expiredCount > 0 ? 'text-error' : 'text-on-surface'}`}>
              {loading ? "..." : expiredCount}
            </p>
            <p className={`font-body text-xs font-medium mt-2 ${expiredCount > 0 ? 'text-error-variant' : 'text-on-surface-variant'}`}>
              Đã vượt quá hạn sử dụng
            </p>
          </div>
        </div>
      </div>

      {/* Filters & Table Card */}
      <div className="bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low flex flex-col overflow-hidden">
        
        {/* Filter Bar */}
        <div className="p-6 border-b border-surface-container-low flex flex-wrap gap-4 items-center justify-between bg-surface-container-lowest">
          <div className="flex flex-wrap items-center gap-4 flex-1">
            {/* Search */}
            <div className="relative w-full max-w-sm">
              <svg className="w-5 h-5 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input 
                type="text" 
                placeholder="Tìm theo số lô, tên thuốc, hoạt chất..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-surface-container-low border border-transparent rounded-xl py-2.5 pl-11 pr-4 font-body text-sm text-on-surface focus:outline-none focus:border-primary transition-colors" 
              />
            </div>

            {/* Expiry Filter Dropdown */}
            <div className="flex items-center gap-2">
              <span className="font-body text-xs font-bold text-on-surface-variant uppercase tracking-wider">Hạn dùng:</span>
              <select 
                value={expiryFilter}
                onChange={(e) => setExpiryFilter(e.target.value as any)}
                className="bg-surface-container-low border border-transparent rounded-xl py-2.5 px-4 font-body text-sm font-semibold text-on-surface focus:outline-none focus:border-primary transition-colors cursor-pointer"
              >
                <option value="all">Tất cả hạn dùng</option>
                <option value="normal">Bình thường (Còn hạn tốt)</option>
                <option value="near_expiry">Cận hạn (≤ 30 ngày)</option>
                <option value="expired">Đã hết hạn</option>
              </select>
            </div>
          </div>
          
          <div className="font-body text-xs text-on-surface-variant font-semibold">
            Tìm thấy {filteredLots.length} lô phù hợp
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
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Số Lô</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Tên Dược Phẩm & Hoạt Chất</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Ngày Sản Xuất</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Hạn Sử Dụng</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Đơn Giá Nhập</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Số Lượng Lô Tồn</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Tổng Giá Trị</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low font-body text-sm">
                {filteredLots.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-on-surface-variant text-sm">
                      Không tìm thấy lịch sử nhập lô thuốc nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  filteredLots.map((lot: any) => {
                    const med = medicines.find((m: any) => m.medicineId === lot.medicineId);
                    const unit = med?.unit || 'đơn vị';
                    const activeIngredient = med?.activeIngredient || "Chưa cập nhật hoạt chất";
                    
                    const isExpired = isLotExpired(lot.expiryDate);
                    const isNear = isLotNearExpiry(lot.expiryDate);
                    
                    const totalPrice = (lot.importPrice || 0) * (lot.quantity || 0);

                    return (
                      <tr 
                        key={lot.medicineLotId} 
                        className={`${
                          isExpired 
                            ? 'bg-error-container/5 hover:bg-error-container/10' 
                            : isNear 
                              ? 'bg-amber-500/5 hover:bg-amber-500/10' 
                              : 'hover:bg-surface-container-lowest/80'
                        } transition-colors`}
                      >
                        <td className="py-4 px-6 font-bold text-on-surface">
                          {lot.lotNumber}
                        </td>
                        <td className="py-4 px-6">
                          <p className="font-display font-bold text-on-surface">{lot.medicineName || med?.medicineName}</p>
                          <p className="text-xs text-on-surface-variant mt-0.5">{activeIngredient}</p>
                        </td>
                        <td className="py-4 px-6 text-center text-on-surface-variant">
                          {lot.manufacturingDate ? new Date(lot.manufacturingDate).toLocaleDateString('vi-VN') : "—"}
                        </td>
                        <td className="py-4 px-6 text-center">
                          <div className="flex flex-col items-center">
                            <span className={`font-bold ${isExpired ? 'text-error' : isNear ? 'text-amber-600' : 'text-on-surface'}`}>
                              {lot.expiryDate ? new Date(lot.expiryDate).toLocaleDateString('vi-VN') : "—"}
                            </span>
                            {isExpired && (
                              <span className="mt-1 font-bold text-[9px] text-error bg-error-container/30 px-1.5 py-0.5 rounded uppercase tracking-wider">Hết hạn</span>
                            )}
                            {!isExpired && isNear && (
                              <span className="mt-1 font-bold text-[9px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded uppercase tracking-wider">Cận hạn</span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-6 text-center font-semibold text-on-surface">
                          {lot.importPrice ? `${lot.importPrice.toLocaleString('vi-VN')} đ` : "—"}
                        </td>
                        <td className="py-4 px-6 text-center">
                          <span className="font-bold text-on-surface">{lot.quantity?.toLocaleString()}</span>
                          <span className="text-xs text-on-surface-variant ml-1 font-medium">({unit})</span>
                        </td>
                        <td className="py-4 px-6 text-center font-bold text-primary">
                          {totalPrice ? `${totalPrice.toLocaleString('vi-VN')} đ` : "0 đ"}
                        </td>
                        <td className="py-4 px-6 text-center">
                          <button
                            onClick={() => handleDeleteLot(lot.medicineLotId, lot.lotNumber)}
                            className="p-2 rounded-xl text-error hover:bg-error-container/10 transition-colors"
                            title="Hủy bỏ lô thuốc"
                          >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

    </div>
  );
};

export default MedicineImportHistoryPage;
