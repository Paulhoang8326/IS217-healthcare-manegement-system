import React, { useState, useEffect } from 'react';
import { 
  getLabTests, 
  createLabTest, 
  updateLabTest, 
  deactivateLabTest 
} from '../../services/labService';
import { 
  getMedicalServices, 
  createMedicalService, 
  updateMedicalService, 
  deactivateMedicalService 
} from '../../services/medicalServiceService';
import { 
  getConsultationFees, 
  createConsultationFee, 
  updateConsultationFee, 
  deactivateConsultationFee 
} from '../../services/consultationFeeService';
import { getSpecialties } from '../../services/specialtyService';
import toast from 'react-hot-toast';
import { 
  Search, 
  Plus, 
  Edit2, 
  RefreshCw, 
  Check, 
  X,
  SlidersHorizontal,
  DollarSign
} from 'lucide-react';

const PriceManagementPage: React.FC = () => {
  // Tabs: 'lab' | 'service' | 'fee'
  const [activeTab, setActiveTab] = useState<'lab' | 'service' | 'fee'>('lab');
  const [labTests, setLabTests] = useState<any[]>([]);
  const [medicalServices, setMedicalServices] = useState<any[]>([]);
  const [consultationFees, setConsultationFees] = useState<any[]>([]);
  const [specialties, setSpecialties] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [editingItem, setEditingItem] = useState<any>(null);
  
  // Generic / Test & Service Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState<number>(0);
  const [active, setActive] = useState(true);

  // Consultation Fee Specific Form State
  const [feeCode, setFeeCode] = useState('');
  const [feeName, setFeeName] = useState('');
  const [selectedSpecialtyId, setSelectedSpecialtyId] = useState<string>('');

  // Fetch Specialties
  const fetchSpecialtiesList = async () => {
    try {
      const res = await getSpecialties();
      const data = Array.isArray(res) ? res : (res.data || res.result || []);
      setSpecialties(data);
    } catch (error) {
      console.error('Không thể tải danh sách chuyên khoa:', error);
    }
  };

  // Fetch Data
  const fetchData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'lab') {
        const res = await getLabTests();
        const data = Array.isArray(res) ? res : (res.data || res.result || []);
        setLabTests(data);
      } else if (activeTab === 'service') {
        const res = await getMedicalServices();
        const data = Array.isArray(res) ? res : (res.data || res.result || []);
        setMedicalServices(data);
      } else if (activeTab === 'fee') {
        const res = await getConsultationFees();
        const data = Array.isArray(res) ? res : (res.data || res.result || []);
        setConsultationFees(data);
      }
    } catch (error) {
      console.error(error);
      toast.error('Không thể tải danh sách dữ liệu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSpecialtiesList();
  }, []);

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const handleOpenAddModal = () => {
    setModalMode('add');
    setEditingItem(null);
    setName('');
    setDescription('');
    setPrice(0);
    setActive(true);
    setFeeCode('');
    setFeeName('');
    setSelectedSpecialtyId(specialties[0]?.specialtyId?.toString() || '');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item: any) => {
    setModalMode('edit');
    setEditingItem(item);
    if (activeTab === 'lab') {
      setName(item.labTestName || '');
      setDescription(item.description || '');
      setPrice(item.price || 0);
      setActive(item.active !== false);
    } else if (activeTab === 'service') {
      setName(item.medicalServiceName || '');
      setDescription(item.description || '');
      setPrice(item.price || 0);
      setActive(item.active !== false);
    } else if (activeTab === 'fee') {
      setFeeCode(item.feeCode || '');
      setFeeName(item.feeName || '');
      setPrice(item.price || 0);
      setSelectedSpecialtyId(item.specialtyId?.toString() || '');
      setActive(item.active !== false);
    }
    setIsModalOpen(true);
  };

  const handleDeactivate = async (item: any) => {
    const id = activeTab === 'lab' 
      ? item.labTestId 
      : activeTab === 'service' 
        ? item.medServiceId 
        : item.feeId;

    const nameStr = activeTab === 'lab' 
      ? item.labTestName 
      : activeTab === 'service' 
        ? item.medicalServiceName 
        : item.feeName;

    if (!window.confirm(`Bạn có chắc chắn muốn ngưng hoạt động mục này: ${nameStr}?`)) {
      return;
    }

    try {
      if (activeTab === 'lab') {
        await deactivateLabTest(id);
      } else if (activeTab === 'service') {
        await deactivateMedicalService(id);
      } else if (activeTab === 'fee') {
        await deactivateConsultationFee(id);
      }
      toast.success('Đã ngưng hoạt động thành công');
      fetchData();
    } catch (error) {
      console.error(error);
      toast.error('Lỗi khi ngưng hoạt động');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (activeTab === 'fee') {
      if (!feeCode.trim() || !feeName.trim()) {
        toast.error('Vui lòng nhập đầy đủ mã và tên phí khám');
        return;
      }
      if (!selectedSpecialtyId) {
        toast.error('Vui lòng chọn chuyên khoa tương ứng');
        return;
      }
    } else {
      if (!name.trim()) {
        toast.error('Vui lòng nhập tên');
        return;
      }
    }

    if (price < 0) {
      toast.error('Giá tiền không thể âm');
      return;
    }

    try {
      if (activeTab === 'fee') {
        const payload = {
          feeCode: feeCode.trim(),
          feeName: feeName.trim(),
          specialtyId: Number(selectedSpecialtyId),
          price: price,
          active: active
        };

        if (modalMode === 'add') {
          await createConsultationFee(payload);
          toast.success('Thêm mới phí khám thành công');
        } else {
          await updateConsultationFee(editingItem.feeId, payload);
          toast.success('Cập nhật phí khám thành công');
        }
      } else {
        const isLab = activeTab === 'lab';
        const payload: any = {};
        if (isLab) {
          payload.labTestName = name;
        } else {
          payload.medicalServiceName = name;
        }
        payload.description = description;
        payload.price = price;
        payload.active = active;

        if (modalMode === 'add') {
          if (isLab) {
            await createLabTest(payload);
          } else {
            await createMedicalService(payload);
          }
          toast.success('Thêm mới thành công');
        } else {
          const id = isLab ? editingItem.labTestId : editingItem.medServiceId;
          if (isLab) {
            await updateLabTest(id, payload);
          } else {
            await updateMedicalService(id, payload);
          }
          toast.success('Cập nhật thành công');
        }
      }
      setIsModalOpen(false);
      fetchData();
    } catch (error) {
      console.error(error);
      toast.error('Gặp lỗi trong quá trình lưu dữ liệu');
    }
  };

  // Filter & Search Logic
  const itemIdField = activeTab === 'lab' ? 'labTestId'
    : activeTab === 'service' ? 'medServiceId' : 'feeId';

  const getFilteredItems = () => {
    const list = activeTab === 'lab' 
      ? labTests 
      : activeTab === 'service' 
        ? medicalServices 
        : consultationFees;

    return list.filter(item => {
      let matchesSearch: boolean;
      if (activeTab === 'fee') {
        const code = item.feeCode || '';
        const fName = item.feeName || '';
        const specialtyName = item.specialtyName || item.specialty || '';
        matchesSearch = 
          code.toLowerCase().includes(searchTerm.toLowerCase()) ||
          fName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          specialtyName.toLowerCase().includes(searchTerm.toLowerCase());
      } else {
        const itemName = (activeTab === 'lab' ? item.labTestName : item.medicalServiceName) || '';
        const itemDesc = item.description || '';
        matchesSearch = 
          itemName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          itemDesc.toLowerCase().includes(searchTerm.toLowerCase());
      }
      
      const itemStatus = item.active !== false;
      const matchesStatus = 
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && itemStatus) ||
        (statusFilter === 'INACTIVE' && !itemStatus);

      return matchesSearch && matchesStatus;
    }).sort((a, b) => Number(a[itemIdField]) - Number(b[itemIdField]));
  };

  const filteredItems = getFilteredItems();

  return (
    <div className="flex flex-col space-y-6 animate-fade-in pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="font-display text-[2rem] font-bold text-on-surface tracking-tight leading-tight">
            Quản lý Giá & Biểu phí Bệnh viện
          </h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">
            Điều chỉnh biểu phí xét nghiệm lâm sàng, dịch vụ kỹ thuật cận lâm sàng và giá các loại hình khám bệnh
          </p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={fetchData} 
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 border border-slate-200 hover:border-primary rounded-xl text-sm font-bold text-slate-600 hover:text-primary transition-all bg-white shadow-sm"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            Làm mới
          </button>
          <button 
            onClick={handleOpenAddModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-primary text-white hover:bg-primary/90 rounded-xl text-sm font-bold transition-all shadow-md shadow-primary/10 hover:shadow-lg hover:shadow-primary/20"
          >
            <Plus size={16} />
            {activeTab === 'lab' 
              ? 'Thêm xét nghiệm' 
              : activeTab === 'service' 
                ? 'Thêm dịch vụ' 
                : 'Thêm phí khám'
            }
          </button>
        </div>
      </div>

      {/* Tabs Switcher */}
      <div className="flex border-b border-surface-container-low overflow-x-auto scrollbar-hide">
        <button
          onClick={() => {
            setActiveTab('lab');
            setSearchTerm('');
          }}
          className={`px-6 py-3 font-display font-bold text-sm tracking-wide transition-all border-b-2 whitespace-nowrap ${
            activeTab === 'lab'
              ? 'border-primary text-primary font-black'
              : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Xét nghiệm lâm sàng (Lab Tests)
        </button>
        <button
          onClick={() => {
            setActiveTab('service');
            setSearchTerm('');
          }}
          className={`px-6 py-3 font-display font-bold text-sm tracking-wide transition-all border-b-2 whitespace-nowrap ${
            activeTab === 'service'
              ? 'border-primary text-primary font-black'
              : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Dịch vụ y tế (Medical Services)
        </button>
        <button
          onClick={() => {
            setActiveTab('fee');
            setSearchTerm('');
          }}
          className={`px-6 py-3 font-display font-bold text-sm tracking-wide transition-all border-b-2 whitespace-nowrap ${
            activeTab === 'fee'
              ? 'border-primary text-primary font-black'
              : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Giá khám bệnh (Consultation Fees)
        </button>
      </div>

      {/* Filters Area */}
      <div className="bg-surface-container-lowest rounded-[24px] p-5 shadow-ambient border border-surface-container-low flex flex-col md:flex-row gap-4 items-center">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input 
            type="text"
            placeholder={
              activeTab === 'lab' 
                ? "Tìm theo tên xét nghiệm hoặc mô tả..." 
                : activeTab === 'service' 
                  ? "Tìm theo tên dịch vụ hoặc mô tả..."
                  : "Tìm theo tên phí khám, mã phí hoặc chuyên khoa..."
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl pl-11 pr-4 py-2.5 font-body text-sm font-semibold text-on-surface focus:outline-none focus:border-primary transition-all placeholder:text-slate-400"
          />
        </div>
        <div className="flex gap-3 w-full md:w-auto">
          <div className="flex items-center gap-2 bg-surface-container-low border border-outline-variant/30 rounded-xl px-3 py-2 w-full md:w-auto">
            <SlidersHorizontal size={16} className="text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-transparent border-none text-sm font-bold text-slate-600 focus:outline-none appearance-none cursor-pointer pr-6"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang hoạt động</option>
              <option value="INACTIVE">Ngừng hoạt động</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low overflow-hidden flex flex-col">
        <div className="p-6 border-b border-surface-container-low flex justify-between items-center bg-surface-container-lowest">
          <h2 className="font-display font-bold text-lg text-on-surface">
            Danh sách hiển thị ({filteredItems.length})
          </h2>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-slate-400">
              <RefreshCw className="animate-spin mx-auto mb-2 text-primary" size={32} />
              <p className="font-bold">Đang tải biểu phí dịch vụ...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-12 text-center text-slate-400">
              <p className="font-bold">Không tìm thấy kết quả nào phù hợp.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-low/50">
                {activeTab === 'fee' ? (
                  <tr>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-20">Mã ID</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-36">Mã Phí Khám</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Tên Gọi Biểu Phí</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Chuyên Khoa</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-36 text-right">Đơn Giá</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-32 text-center">Trạng thái</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-32 text-center">Thao tác</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-20">Mã</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Tên gọi</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Mô tả</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-36 text-right">Đơn giá</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-32 text-center">Trạng thái</th>
                    <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low w-32 text-center">Thao tác</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-surface-container-low">
                {filteredItems.map((item, idx) => {
                  const itemId = item[itemIdField];

                  const itemName = activeTab === 'lab' 
                    ? item.labTestName 
                    : activeTab === 'service' 
                      ? item.medicalServiceName 
                      : item.feeName;

                  const isActive = item.active !== false;

                  return (
                    <tr key={itemId || idx} className="hover:bg-surface-container-lowest/80 transition-colors">
                      <td className="py-4 px-6 font-body text-sm font-bold text-slate-500">
                        {itemId}
                      </td>
                      {activeTab === 'fee' && (
                        <td className="py-4 px-6 font-body text-sm font-bold text-primary">
                          {item.feeCode}
                        </td>
                      )}
                      <td className="py-4 px-6">
                        <div className="font-body text-sm font-black text-slate-800 leading-tight">
                          {itemName}
                        </div>
                      </td>
                      {activeTab === 'fee' ? (
                        <td className="py-4 px-6">
                          <span className="inline-block bg-slate-100 text-slate-700 px-2.5 py-1 rounded-xl text-xs font-bold border border-slate-200">
                            {item.specialtyName || item.specialty || `Mã khoa: ${item.specialtyId}`}
                          </span>
                        </td>
                      ) : (
                        <td className="py-4 px-6">
                          <p className="font-body text-xs text-slate-500 line-clamp-2 max-w-[400px]">
                            {item.description || <span className="italic text-slate-300">Không có mô tả</span>}
                          </p>
                        </td>
                      )}
                      <td className="py-4 px-6 text-right">
                        <span className="font-display text-sm font-black text-primary">
                          {(item.price || 0).toLocaleString('vi-VN')} đ
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          isActive 
                            ? 'bg-green-50 text-green-700 border-green-200' 
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}>
                          {isActive ? 'Hoạt động' : 'Ngưng'}
                        </span>
                      </td>
                      <td className="py-4 px-6">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => handleOpenEditModal(item)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-primary hover:border-primary/50 transition-colors"
                            title="Sửa thông tin & giá"
                          >
                            <Edit2 size={14} />
                          </button>
                          {isActive ? (
                            <button
                              onClick={() => handleDeactivate(item)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-red-500 hover:border-red-200 transition-colors"
                              title="Ngưng hoạt động"
                            >
                              <X size={14} />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleOpenEditModal({ ...item, active: true })}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-green-500 hover:border-green-200 transition-colors"
                              title="Kích hoạt lại"
                            >
                              <Check size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Elegant Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-lg rounded-[28px] shadow-2xl border border-slate-100 overflow-hidden transform transition-all animate-scale-up">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="font-display font-black text-lg text-slate-800">
                {modalMode === 'add' 
                  ? (activeTab === 'lab' 
                      ? 'Thêm Xét Nghiệm Mới' 
                      : activeTab === 'service' 
                        ? 'Thêm Dịch Vụ Y Tế Mới' 
                        : 'Thêm Biểu Phí Khám Bệnh Mới')
                  : (activeTab === 'lab' 
                      ? 'Cập Nhật Xét Nghiệm' 
                      : activeTab === 'service' 
                        ? 'Cập Nhật Dịch Vụ Y Tế' 
                        : 'Cập Nhật Biểu Phí Khám Bệnh')
                }
              </h3>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmit}>
              <div className="p-6 space-y-4">
                {activeTab === 'fee' ? (
                  <>
                    {/* Fee Code */}
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                        Mã phí khám (Fee Code) *
                      </label>
                      <input
                        type="text"
                        required
                        disabled={modalMode === 'edit'}
                        value={feeCode}
                        onChange={(e) => setFeeCode(e.target.value.toUpperCase())}
                        className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none font-black text-primary text-sm transition-all disabled:bg-slate-50 disabled:text-slate-400"
                        placeholder="Ví dụ: FEE_NOI_KHOA"
                      />
                    </div>

                    {/* Fee Name */}
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                        Tên gọi biểu phí *
                      </label>
                      <input
                        type="text"
                        required
                        value={feeName}
                        onChange={(e) => setFeeName(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none font-semibold text-slate-800 text-sm transition-all"
                        placeholder="Ví dụ: Khám nội khoa tổng quát"
                      />
                    </div>

                    {/* Specialty Dropdown */}
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                        Thuộc chuyên khoa *
                      </label>
                      <select
                        value={selectedSpecialtyId}
                        onChange={(e) => setSelectedSpecialtyId(e.target.value)}
                        required
                        className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none font-bold text-slate-700 text-sm bg-white cursor-pointer"
                      >
                        <option value="">-- Chọn chuyên khoa --</option>
                        {specialties.map((spec) => (
                          <option key={spec.specialtyId} value={spec.specialtyId}>
                            {spec.specialtyName} ({spec.specialtyCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Name */}
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                        {activeTab === 'lab' ? 'Tên xét nghiệm *' : 'Tên dịch vụ y tế *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none font-semibold text-slate-800 text-sm transition-all"
                        placeholder={activeTab === 'lab' ? "Ví dụ: Xét nghiệm công thức máu toàn bộ (CBC)" : "Ví dụ: Chụp X-quang phổi thẳng"}
                      />
                    </div>

                    {/* Description */}
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                        Mô tả thông tin chi tiết
                      </label>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none font-semibold text-slate-800 text-sm transition-all"
                        placeholder="Nhập ghi chú hoặc yêu cầu chuẩn bị trước khi thực hiện xét nghiệm/dịch vụ..."
                      />
                    </div>
                  </>
                )}

                {/* Price */}
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                    Biểu giá niêm yết (VNĐ) *
                  </label>
                  <div className="relative">
                    <DollarSign className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      type="number"
                      required
                      min={0}
                      value={price}
                      onChange={(e) => setPrice(Number(e.target.value))}
                      className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none font-black text-slate-800 text-sm transition-all"
                      placeholder="0"
                    />
                  </div>
                </div>

                {/* Status Toggle (Only in Edit mode) */}
                {modalMode === 'edit' && (
                  <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                    <div>
                      <span className="font-bold text-slate-700 text-xs block">Trạng thái hoạt động</span>
                      <span className="text-[10px] text-slate-400">Cho phép đặt lịch và kê đơn lâm sàng</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActive(!active)}
                      className={`w-12 h-6 rounded-full p-1 transition-all duration-300 ${
                        active ? 'bg-primary' : 'bg-slate-300'
                      }`}
                    >
                      <div className={`w-4 h-4 rounded-full bg-white transition-all duration-300 transform ${
                        active ? 'translate-x-6' : 'translate-x-0'
                      }`} />
                    </button>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-50 transition-all text-xs"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-primary text-white rounded-xl font-bold shadow-md shadow-primary/10 hover:shadow-lg hover:shadow-primary/20 transition-all text-xs"
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PriceManagementPage;
