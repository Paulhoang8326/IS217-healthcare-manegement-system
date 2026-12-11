import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { getMedicalServiceRequestById, uploadMedicalServiceResultPdf, updateMedicalServiceResultForRequest, updateMedicalServiceRequestStatus } from '../../services/medicalServiceService';
import toast from 'react-hot-toast';

const MedicalServiceResultEntryPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const requestId = searchParams.get('requestId');
  const navigate = useNavigate();

  const [requestDetail, setRequestDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [conclusion, setConclusion] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (requestId) {
      fetchRequestDetail(requestId);
    } else {
      toast.error('Không tìm thấy ID yêu cầu dịch vụ');
      navigate('/medical-services');
    }
  }, [requestId]);

  const handleStartCollection = async () => {
    if (!requestId) return;
    try {
      setLoading(true);
      await updateMedicalServiceRequestStatus(requestId, { status: 'SAMPLE_COLLECTED' });
      toast.success('Đã tiếp nhận dịch vụ kỹ thuật và bắt đầu thực hiện thành công!');
      await fetchRequestDetail(requestId);
    } catch (error) {
      console.error(error);
      toast.error('Có lỗi xảy ra khi cập nhật trạng thái');
      setLoading(false);
    }
  };

  const fetchRequestDetail = async (id: string) => {
    try {
      const res = await getMedicalServiceRequestById(id);
      const data = res.data || res;
      setRequestDetail(data);
    } catch (error) {
      console.error(error);
      toast.error('Lỗi khi tải chi tiết yêu cầu dịch vụ y tế');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (file.type !== 'application/pdf') {
        toast.error('Chỉ hỗ trợ file định dạng PDF');
        return;
      }
      setPdfFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.type !== 'application/pdf') {
        toast.error('Chỉ hỗ trợ file định dạng PDF');
        return;
      }
      setPdfFile(file);
    }
  };

  const handleSubmit = async () => {
    if (!pdfFile && !conclusion.trim()) {
      toast.error('Vui lòng tải lên file PDF kết quả hoặc nhập kết luận lâm sàng');
      return;
    }
    
    setIsSubmitting(true);
    try {
      // 1. Upload PDF if exists
      if (pdfFile) {
        await uploadMedicalServiceResultPdf(requestId, pdfFile);
      }
      
      // 2. Submit text conclusion
      const resultNotes = conclusion.trim() || 'Đã tải lên báo cáo chẩn đoán PDF';
      await updateMedicalServiceResultForRequest(requestId, {
        resultData: resultNotes
      });

      toast.success('Lưu kết quả dịch vụ thành công!');
      navigate('/medical-services');
    } catch (error) {
      console.error(error);
      toast.error('Có lỗi xảy ra khi lưu kết quả');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return <div className="p-12 text-center text-slate-500 font-bold">Đang tải dữ liệu...</div>;
  }

  if (!requestDetail) {
    return <div className="p-12 text-center text-rose-500 font-bold">Không tìm thấy thông tin dịch vụ.</div>;
  }

  const isCompleted = requestDetail.status === 'RESULT_AVAILABLE';
  const isNotCollected = requestDetail.status === 'NOT_COLLECTED';

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 text-slate-800 animate-fade-in pb-[120px]">
      
      {/* Header & Navigation */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-8">
        <div>
          <button 
            onClick={() => navigate('/medical-services')}
            className="group flex items-center gap-2 text-sm font-black text-emerald-600 hover:text-emerald-750 transition-colors mb-2"
          >
            <span className="group-hover:-translate-x-1 transition-transform">←</span> Quay lại danh sách dịch vụ kỹ thuật
          </button>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight leading-none">
            Nhập Kết quả Dịch vụ Y tế
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-2">
            Ghi nhận kết luận chẩn đoán hình ảnh, thủ thuật và tải lên báo cáo kết quả PDF
          </p>
        </div>
      </div>

      <div className="space-y-8">
        
        {/* Patient & Dossier Info Card */}
        <div className="bg-gradient-to-br from-emerald-50 via-white to-slate-50 rounded-[32px] p-8 text-slate-800 shadow-sm relative overflow-hidden border border-slate-200">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-150/20 rounded-full blur-3xl pointer-events-none"></div>
          
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-1">
            <div className="flex items-start md:items-center gap-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100/80 border border-emerald-200/50 flex items-center justify-center text-emerald-700 shrink-0 shadow-sm font-black text-2xl tracking-wider">
                {requestDetail.patientName ? requestDetail.patientName.charAt(0).toUpperCase() : 'BN'}
              </div>
              <div>
                <span className="inline-flex px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-700 border border-emerald-200/50 mb-2">
                  Yêu Cầu Thực Hiện {requestDetail.medServiceRequestId}
                </span>
                <h2 className="text-2xl font-black text-slate-900 tracking-tight leading-tight">
                  {requestDetail.patientName || "Bệnh Nhân Chưa Có Tên"}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-sm text-slate-500 font-bold">
                  <span>Mã Bệnh Án: <strong className="text-emerald-900">{requestDetail.medicalRecordId}</strong></span>
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300"></span>
                  <span>Dịch vụ: <strong className="text-emerald-900">{requestDetail.items?.map((it: any) => it.medicalServiceName).join(', ') || 'N/A'}</strong></span>
                </div>
              </div>
            </div>
            
            <div className="bg-slate-100/50 border border-slate-200 rounded-2xl p-4 min-w-[160px] text-left md:text-right shrink-0">
              <span className="text-[10px] text-slate-455 font-black block uppercase tracking-wider mb-1">TRẠNG THÁI HIỆN TẠI</span>
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                isCompleted 
                  ? 'bg-emerald-100 text-emerald-700 border border-emerald-250 shadow-sm' 
                  : isNotCollected 
                    ? 'bg-amber-100 text-amber-700 border border-amber-250 shadow-sm'
                    : 'bg-blue-100 text-blue-700 border border-blue-250 shadow-sm'
              }`}>
                <span className={`w-2 h-2 rounded-full ${isCompleted ? 'bg-emerald-500' : isNotCollected ? 'bg-amber-500' : 'bg-blue-500'}`}></span>
                {isCompleted ? 'Đã Hoàn Thành' : isNotCollected ? 'Chờ Tiếp Nhận' : 'Đang Thực Hiện'}
              </span>
            </div>
          </div>
        </div>

        {/* Action Panel / Collection Warning */}
        {isNotCollected ? (
          <div className="bg-white rounded-[32px] border border-slate-200 p-8 shadow-ambient text-center flex flex-col items-center justify-center gap-6 min-h-[320px]">
            <div className="w-20 h-20 bg-emerald-50 border border-emerald-200 rounded-3xl flex items-center justify-center text-emerald-500 animate-pulse">
              <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
            </div>
            <div>
              <h3 className="text-xl font-black text-slate-800">Yêu cầu dịch vụ y tế này chưa được tiếp nhận</h3>
              <p className="text-sm text-slate-500 font-semibold mt-2 max-w-[460px] mx-auto leading-relaxed">
                Để đảm bảo quy trình y khoa, kỹ thuật viên cần tiếp nhận thực hiện dịch vụ kỹ thuật trước khi tiến hành cập nhật kết luận chuyên môn hoặc tải tệp kết quả.
              </p>
            </div>
            <button 
              onClick={handleStartCollection}
              className="px-8 py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold text-sm shadow-md hover:-translate-y-0.5 transition-all flex items-center gap-2"
            >
              🚀 Tiếp nhận & Bắt đầu thực hiện ngay
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-[32px] border border-slate-200 shadow-ambient overflow-hidden">
            
            {/* Header of Action Panel */}
            <div className="bg-slate-50 border-b border-slate-200 px-8 py-5 flex items-center justify-between">
              <span className="text-xs font-black text-slate-500 uppercase tracking-widest">
                Hồ sơ Báo cáo chẩn đoán & Kết quả
              </span>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
                Hỗ trợ: PDF dung lượng tới 10MB
              </span>
            </div>

            <div className="p-8 space-y-8">
              
              {/* File Upload Zone */}
              <div className="space-y-3">
                <label className="block text-sm font-black text-slate-900 uppercase tracking-wider">
                  1. Đính kèm File báo cáo chuyên môn (PDF)
                </label>
                
                {!isCompleted ? (
                  <div 
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-3 border-dashed rounded-3xl p-10 flex flex-col items-center justify-center text-center transition-all cursor-pointer group
                      ${pdfFile 
                        ? 'border-emerald-500 bg-emerald-50/50 shadow-inner' 
                        : 'border-slate-300 hover:border-emerald-400 hover:bg-slate-50 bg-slate-50/50 hover:shadow-md'
                      }
                    `}
                  >
                    <input 
                      type="file" 
                      accept="application/pdf"
                      className="hidden" 
                      ref={fileInputRef}
                      onChange={handleFileChange}
                    />
                    
                    {pdfFile ? (
                      <div className="animate-scale-in flex flex-col items-center">
                        <div className="w-20 h-20 bg-emerald-600 text-white rounded-3xl flex items-center justify-center mb-4 shadow-lg group-hover:scale-105 transition-transform">
                          <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                          </svg>
                        </div>
                        <p className="font-black text-emerald-950 text-xl tracking-tight max-w-[400px] truncate">{pdfFile.name}</p>
                        <p className="text-sm font-bold text-emerald-600 mt-1.5 bg-white border border-emerald-200 px-4 py-1.5 rounded-full shadow-sm">
                          {(pdfFile.size / 1024 / 1024).toFixed(2)} MB • Bấm để chọn báo cáo khác
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center">
                        <div className="w-20 h-20 bg-white border border-slate-200 text-slate-400 rounded-3xl flex items-center justify-center mb-4 shadow-sm group-hover:text-emerald-500 group-hover:border-emerald-200 transition-colors">
                          <svg className="w-10 h-10 stroke-current" fill="none" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
                          </svg>
                        </div>
                        <p className="font-black text-slate-800 text-xl tracking-tight">Kéo thả báo cáo chẩn đoán PDF vào đây</p>
                        <p className="text-sm font-bold text-slate-450 mt-1">hoặc click để duyệt tìm tệp từ thiết bị của bạn</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-[24px] p-8 flex items-center justify-center text-center flex-col shadow-sm">
                    <div className="w-16 h-16 bg-emerald-600 text-white rounded-full flex items-center justify-center mb-4 shadow-md">
                      <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7"/>
                      </svg>
                    </div>
                    <p className="font-black text-emerald-950 text-xl tracking-tight">Dịch vụ đã hoàn tất chẩn đoán</p>
                    <p className="text-sm font-semibold text-emerald-700 mt-1.5">Biên bản báo cáo và kết luận chẩn đoán đã được lưu trữ an toàn.</p>
                  </div>
                )}
              </div>

              {/* Notes / Text Conclusion */}
              {!isCompleted && (
                <div className="space-y-3">
                  <label className="block text-sm font-black text-slate-900 uppercase tracking-wider">
                    2. Nhập kết luận chẩn đoán lâm sàng
                  </label>
                  <textarea 
                    value={conclusion}
                    onChange={(e) => setConclusion(e.target.value)}
                    className="w-full bg-slate-50 border-2 border-slate-200 hover:border-slate-350 focus:border-emerald-500 rounded-2xl p-5 font-body text-base text-slate-800 focus:outline-none transition-all min-h-[160px] resize-y placeholder:text-slate-400 placeholder:font-medium font-semibold"
                    placeholder="Nhập mô tả chi tiết các kết quả phát hiện cận lâm sàng, chẩn đoán hình ảnh, siêu âm hoặc thủ thuật chuyên khoa..."
                  ></textarea>
                  
                  <div className="flex items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 font-semibold text-xs leading-relaxed">
                    <span className="w-5 h-5 rounded-full bg-amber-250 flex items-center justify-center text-[10px] font-black border border-amber-300">!</span>
                    <span><strong>Lưu ý:</strong> Bạn cần tải lên báo cáo PDF <strong>HOẶC</strong> điền chi tiết kết luận chuyên môn để có thể lưu hoàn tất quy trình này.</span>
                  </div>
                </div>
              )}

            </div>
          </div>
        )}

      </div>

      {/* Bottom Control Bar */}
      {!isCompleted && !isNotCollected && (
        <div className="mt-8 border-t border-slate-200 pt-6 flex flex-col sm:flex-row justify-between items-center gap-4 bg-slate-50 p-6 rounded-[24px] border border-slate-200">
          <p className="text-slate-550 font-bold text-sm text-center sm:text-left">
            Vui lòng rà soát lại thông tin báo cáo trước khi tiến hành lưu dữ liệu.
          </p>
          <div className="flex gap-4 w-full sm:w-auto">
            <button 
              onClick={() => navigate('/medical-services')}
              className="flex-1 sm:flex-none px-6 py-3.5 border-2 border-slate-200 hover:border-slate-300 text-slate-650 hover:bg-slate-50 rounded-xl font-bold text-sm transition-all bg-white"
            >
              Hủy bỏ
            </button>
            <button 
              onClick={handleSubmit}
              disabled={isSubmitting || (!pdfFile && !conclusion.trim())}
              className="flex-1 sm:flex-none px-8 py-3.5 rounded-xl bg-emerald-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-sm shadow-md hover:bg-emerald-700 hover:shadow-lg transition-all flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <span className="w-5 h-5 border-3 border-white border-t-transparent rounded-full animate-spin"></span>
              ) : null}
              {isSubmitting ? 'Đang gửi...' : 'Xác nhận & Hoàn thành'}
            </button>
          </div>
        </div>
      )}

    </div>
  );
};

export default MedicalServiceResultEntryPage;
