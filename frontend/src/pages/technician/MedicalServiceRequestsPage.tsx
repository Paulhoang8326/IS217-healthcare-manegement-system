import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMedicalServiceRequests, updateMedicalServiceRequestStatus } from '../../services/medicalServiceService';
import toast from 'react-hot-toast';
import { RefreshCw } from 'lucide-react';

const MedicalServiceRequestsPage: React.FC = () => {
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterDate, setFilterDate] = useState<string>('');
  
  const navigate = useNavigate();

  useEffect(() => {
    fetchRequests();
  }, []);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const res = await getMedicalServiceRequests({ size: 100 });
      const data = Array.isArray(res) ? res : (res.content || res.data?.content || res.data || res.result || []);
      setRequests(data);
    } catch (error) {
      console.error(error);
      toast.error('Không thể tải danh sách yêu cầu dịch vụ y tế');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (id: number, newStatus: string) => {
    try {
      await updateMedicalServiceRequestStatus(id, { status: newStatus });
      toast.success('Cập nhật trạng thái thành công');
      fetchRequests();
    } catch (error) {
      console.error(error);
      toast.error('Lỗi khi cập nhật trạng thái');
    }
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'NOT_COLLECTED': return 'bg-orange-100 text-orange-700 border-orange-200';
      case 'SAMPLE_COLLECTED': return 'bg-blue-100 text-blue-700 border-blue-200';
      case 'RESULT_AVAILABLE': return 'bg-green-100 text-green-700 border-green-200';
      default: return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'NOT_COLLECTED': return 'Chờ thực hiện';
      case 'SAMPLE_COLLECTED': return 'Đang thực hiện';
      case 'RESULT_AVAILABLE': return 'Đã có kết quả';
      default: return status || 'Không rõ';
    }
  };

  const filteredRequests = requests.filter(r => {
    const matchesStatus = filterStatus === 'ALL' || r.status === filterStatus;
    let matchesDate = true;
    if (filterDate) {
      const reqDate = new Date(r.createdAt);
      const filterDateObj = new Date(filterDate);
      matchesDate = reqDate.getFullYear() === filterDateObj.getFullYear() &&
                    reqDate.getMonth() === filterDateObj.getMonth() &&
                    reqDate.getDate() === filterDateObj.getDate();
    }
    return matchesStatus && matchesDate;
  });

  const pendingCount = requests.filter(r => r.status === 'NOT_COLLECTED').length;
  const processingCount = requests.filter(r => r.status === 'SAMPLE_COLLECTED').length;
  const completedCount = requests.filter(r => r.status === 'RESULT_AVAILABLE').length;

  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'N/A';
    return new Date(dateStr).toLocaleString('vi-VN');
  };

  return (
    <div className="flex flex-col space-y-6 animate-fade-in pb-12">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="font-display text-[2rem] font-bold text-on-surface tracking-tight leading-tight">Yêu cầu Dịch vụ Y tế</h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">Quản lý và cập nhật kết quả dịch vụ chẩn đoán hình ảnh, thủ thuật</p>
        </div>
        <button 
          onClick={fetchRequests} 
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 border border-slate-200 hover:border-primary rounded-xl text-sm font-bold text-slate-600 hover:text-primary transition-all bg-white"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          Làm mới
        </button>
      </div>

      {/* Summary Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-orange-50 rounded-[24px] p-6 shadow-sm border border-orange-100 flex items-center justify-between">
          <div>
            <p className="font-body text-[10px] font-bold text-orange-600 uppercase tracking-widest mb-1">Chờ thực hiện</p>
            <p className="font-display text-4xl font-bold text-orange-900">{pendingCount}</p>
          </div>
          <div className="w-12 h-12 rounded-full bg-orange-200 flex items-center justify-center text-orange-600">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
        </div>
        
        <div className="bg-blue-50 rounded-[24px] p-6 shadow-sm border border-blue-100 flex items-center justify-between">
          <div>
            <p className="font-body text-[10px] font-bold text-blue-600 uppercase tracking-widest mb-1">Đang thực hiện</p>
            <p className="font-display text-4xl font-bold text-blue-900">{processingCount}</p>
          </div>
          <div className="w-12 h-12 rounded-full bg-blue-200 flex items-center justify-center text-blue-650">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
          </div>
        </div>

        <div className="bg-green-50 rounded-[24px] p-6 shadow-sm border border-green-100 flex items-center justify-between">
          <div>
            <p className="font-body text-[10px] font-bold text-green-600 uppercase tracking-widest mb-1">Đã có kết quả</p>
            <p className="font-display text-4xl font-bold text-green-900">{completedCount}</p>
          </div>
          <div className="w-12 h-12 rounded-full bg-green-200 flex items-center justify-center text-green-600">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
          </div>
        </div>

        <div className="bg-slate-50 rounded-[24px] p-6 shadow-sm border border-slate-200/80 flex items-center justify-between bg-gradient-to-br from-slate-50 to-white">
          <div>
            <p className="font-body text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Tổng chỉ định</p>
            <p className="font-display text-4xl font-bold text-slate-800">{requests.length}</p>
          </div>
          <div className="w-12 h-12 rounded-full bg-slate-200 flex items-center justify-center text-slate-500">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
          </div>
        </div>
      </div>

      {/* Filters Section */}
      <div className="bg-surface-container-lowest rounded-[24px] p-6 shadow-ambient border border-surface-container-low flex flex-wrap gap-6 items-end">
        <div className="flex-1 min-w-[200px]">
          <label className="block font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-2">Trạng thái</label>
          <select 
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-3 font-body text-sm font-bold text-on-surface focus:outline-none focus:border-primary appearance-none animate-fade-in"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="NOT_COLLECTED">Chờ thực hiện</option>
            <option value="SAMPLE_COLLECTED">Đang thực hiện</option>
            <option value="RESULT_AVAILABLE">Đã có kết quả</option>
          </select>
        </div>

        <div className="flex-1 min-w-[200px]">
          <label className="block font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-2">Ngày khám / tạo chỉ định</label>
          <div className="relative">
            <input 
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-2.5 font-body text-sm font-bold text-on-surface focus:outline-none focus:border-primary outline-none"
            />
            {filterDate && (
              <button 
                onClick={() => setFilterDate('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-500 hover:text-rose-700 bg-rose-50 px-2 py-0.5 rounded-lg"
              >
                Xóa
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low overflow-hidden flex flex-col">
        <div className="p-6 border-b border-surface-container-low flex justify-between items-center bg-surface-container-lowest">
          <h2 className="font-display font-bold text-lg text-on-surface">Danh sách dịch vụ ({filteredRequests.length})</h2>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {loading ? (
             <div className="p-12 text-center text-slate-400">
               <RefreshCw className="animate-spin mx-auto mb-2" size={32} />
               <p className="font-bold">Đang tải dữ liệu...</p>
             </div>
          ) : filteredRequests.length === 0 ? (
             <div className="p-12 text-center text-slate-400">
               <p className="font-bold">Không có yêu cầu nào.</p>
             </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-low/50">
                <tr>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Bệnh nhân / Hồ sơ</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Tên Dịch Vụ</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Thời gian YC</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Trạng thái</th>
                  <th className="py-4 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low">
                {filteredRequests.map((req, idx) => (
                  <tr key={idx} className="hover:bg-surface-container-lowest/80 transition-colors">
                    <td className="py-4 px-6">
                      <p className="font-body text-sm font-bold text-slate-800">{req.patientName || 'Chưa cập nhật'}</p>
                      <p className="font-body text-[10px] font-bold text-on-surface-variant mt-0.5">YC: {req.medServiceRequestId} | BA: {req.medRecordId}</p>
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex flex-col gap-1">
                        {req.items && req.items.map((item: any, i: number) => (
                          <span key={i} className="inline-block bg-primary/10 text-primary px-2 py-1 rounded text-[10px] font-bold tracking-wider uppercase border border-primary/20 w-fit">
                            {item.medicalServiceName || `Mã DV: ${item.medServiceId}`}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-4 px-6">
                      <span className="font-body text-sm font-medium text-on-surface-variant">
                        {formatDate(req.createdAt)}
                      </span>
                    </td>
                    <td className="py-4 px-6">
                      <span className={`inline-flex px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${getStatusStyle(req.status)}`}>
                        {getStatusText(req.status)}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-center">
                      <div className="flex justify-center gap-2">
                        {req.status === 'NOT_COLLECTED' && (
                          <button 
                            onClick={() => handleUpdateStatus(req.medServiceRequestId, 'SAMPLE_COLLECTED')}
                            className="px-4 py-1.5 rounded-lg bg-primary text-white font-body text-xs font-bold hover:bg-primary/90 transition-colors shadow-sm"
                          >
                            Bắt đầu thực hiện
                          </button>
                        )}
                        {req.status === 'SAMPLE_COLLECTED' && (
                          <button 
                            onClick={() => navigate(`/medical-service-results-entry?requestId=${req.medServiceRequestId}`)}
                            className="px-4 py-1.5 rounded-lg border border-primary text-primary font-body text-xs font-bold hover:bg-primary/5 transition-colors shadow-sm"
                          >
                            Nhập kết quả
                          </button>
                        )}
                        {req.status === 'RESULT_AVAILABLE' && (
                          <button 
                            onClick={() => navigate(`/medical-service-results-entry?requestId=${req.medServiceRequestId}`)}
                            className="px-4 py-1.5 rounded-lg border border-slate-300 text-slate-500 font-body text-xs font-bold hover:bg-slate-50 transition-colors shadow-sm"
                          >
                            Xem kết quả
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default MedicalServiceRequestsPage;
