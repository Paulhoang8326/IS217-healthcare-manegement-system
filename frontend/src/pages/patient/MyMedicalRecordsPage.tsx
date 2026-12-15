import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMedicalRecords } from '../../services/medicalRecordService';
import toast from 'react-hot-toast';

const MyMedicalRecordsPage: React.FC = () => {
  const navigate = useNavigate();
  const [timeline, setTimeline] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMedicalRecords();
  }, []);

  const fetchMedicalRecords = async () => {
    try {
      setLoading(true);
      const response = await getMedicalRecords();
      // response.data could be wrapped in ApiResponse, usually authService handles it or it returns response.data directly
      // In this project, wrapped API responses are unwrapped by api.ts usually. Let's assume it returns the array or { data: array }
      const records = response.data || response;
      
      const formattedRecords = Array.isArray(records) ? records.map((record: any) => {
        const d = record.appointmentDate ? new Date(record.appointmentDate) : null;
        const dateStr = d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : 'N/A';
        return {
          id: record.medicalRecordId,
          date: dateStr,
        diagnosis: record.initialDiagnosis || 'Đang chờ khám',
        status: record.status === 'COMPLETED' ? 'HOÀN THÀNH' : (record.status === 'IN_PROGRESS' ? 'ĐANG KHÁM' : record.status),
        symptoms: record.clinicalNotes || 'Chưa ghi nhận',
        doctor: record.doctorName || 'Chưa phân công',
        department: record.specialtyName || 'Đa khoa',
        isExpanded: false,
        labResults: [], // Can be fetched on expand
        prescriptions: [], // Can be fetched on expand
        attachments: []
        };
      }) : [];

      setTimeline(formattedRecords);
    } catch (error) {
      console.error('Error fetching medical records:', error);
      toast.error('Không thể tải hồ sơ y tế. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  const toggleExpand = (id: number) => {
    setTimeline(timeline.map(item => 
      item.id === id ? { ...item, isExpanded: !item.isExpanded } : item
    ));
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 text-slate-800 animate-fade-in">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Hồ sơ y tế của tôi</h2>
        <select className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-sm">
          <option>Tất cả thời gian</option>
          <option>6 tháng gần nhất</option>
          <option>1 năm gần nhất</option>
        </select>
      </div>

      <div className="space-y-6 w-full">
        {loading ? (
          <div className="flex justify-center p-12">
            <div className="w-8 h-8 rounded-full border-4 border-indigo-650 border-t-transparent animate-spin"></div>
          </div>
        ) : timeline.length === 0 ? (
          <div className="text-center p-12 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200 flex flex-col items-center justify-center gap-3">
            <p className="text-slate-400 font-bold text-sm">Bạn chưa có lịch sử khám bệnh nào.</p>
          </div>
        ) : (
          <div className="relative pl-8 border-l-2 border-slate-200 space-y-8 ml-4">
            {timeline.map((visit) => (
              <div key={visit.id} className="relative">
                {/* Timeline Dot */}
                <div className={`absolute -left-[41px] top-4 w-5 h-5 rounded-full border-4 border-white transition-colors ${visit.isExpanded ? 'bg-indigo-600 border-indigo-100' : 'bg-slate-200'}`}></div>
                
                <div className={`bg-white rounded-3xl border transition-all overflow-hidden ${visit.isExpanded ? 'border-indigo-200 shadow-md' : 'border-slate-150 hover:border-slate-200 hover:shadow-sm'}`}>
                  
                  {/* Card Header (Clickable) */}
                  <div 
                    className="p-5 flex justify-between items-center cursor-pointer group select-none"
                    onClick={() => toggleExpand(visit.id)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 w-full">
                      <div className="flex flex-col">
                        <span className="font-display font-black text-indigo-650 text-lg">{visit.date}</span>
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{visit.department}</span>
                      </div>
                      
                      <div className="hidden sm:block w-px h-10 bg-slate-100"></div>
                      
                      <div className="flex-1">
                        <h3 className="font-bold text-slate-800 text-base mb-1">{visit.diagnosis}</h3>
                        <p className="text-xs text-slate-450 font-medium line-clamp-1">{visit.symptoms}</p>
                      </div>
                      
                      <span className="inline-flex items-center px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                        {visit.status}
                      </span>
                    </div>
                    <button className="text-slate-450 p-2 rounded-full group-hover:bg-slate-50 transition-colors ml-2 shrink-0">
                      <svg className={`w-5 h-5 transition-transform ${visit.isExpanded ? 'rotate-180 text-indigo-600' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" /></svg>
                    </button>
                  </div>

                  {/* Expanded Content */}
                  {visit.isExpanded && (
                    <div className="p-6 border-t border-slate-100 bg-slate-50/20 space-y-8 animate-fade-in">
                      
                      {/* Summary */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50/50 rounded-2xl p-5 border border-slate-100 shadow-inner">
                        <div>
                          <p className="text-[10px] font-black text-indigo-650 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                            Triệu chứng ghi nhận
                          </p>
                          <p className="text-sm font-semibold text-slate-700 leading-relaxed">{visit.symptoms}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-black text-indigo-650 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                            Bác sĩ phụ trách
                          </p>
                          <p className="text-sm font-black text-slate-800">BS. {visit.doctor}</p>
                        </div>
                      </div>

                      {/* Redirection Shortcuts */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                        {/* Prescription Shortcut Card */}
                        <div 
                          onClick={() => navigate(`/patient/prescriptions?recordId=${visit.id}`)}
                          className="flex items-center gap-4 bg-white hover:bg-indigo-50/30 p-5 rounded-2xl border border-slate-150 hover:border-indigo-200 transition-all cursor-pointer group shadow-sm active:scale-98"
                        >
                          <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>
                          </div>
                          <div className="flex-1">
                            <h4 className="font-bold text-slate-800 text-sm group-hover:text-indigo-650 transition-colors mb-0.5">Xem Đơn Thuốc Chi Tiết</h4>
                            <p className="text-xs text-slate-400 font-medium">Bao gồm tên thuốc, liều lượng sử dụng và hướng dẫn từ bác sĩ.</p>
                          </div>
                          <div className="text-slate-300 group-hover:text-indigo-600 transition-colors">
                            <svg className="w-5 h-5 transform group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
                          </div>
                        </div>

                        {/* Lab tests Shortcut Card */}
                        <div 
                          onClick={() => navigate(`/patient/lab-tests?recordId=${visit.id}`)}
                          className="flex items-center gap-4 bg-white hover:bg-indigo-50/30 p-5 rounded-2xl border border-slate-150 hover:border-indigo-200 transition-all cursor-pointer group shadow-sm active:scale-98"
                        >
                          <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                          </div>
                          <div className="flex-1">
                            <h4 className="font-bold text-slate-800 text-sm group-hover:text-indigo-650 transition-colors mb-0.5">Xem Kết Quả Xét Nghiệm & Dịch Vụ</h4>
                            <p className="text-xs text-slate-400 font-medium">Bao gồm chỉ định cận lâm sàng, kết quả xét nghiệm và chỉ số bình thường.</p>
                          </div>
                          <div className="text-slate-300 group-hover:text-indigo-600 transition-colors">
                            <svg className="w-5 h-5 transform group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
                          </div>
                        </div>
                      </div>

                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default MyMedicalRecordsPage;
