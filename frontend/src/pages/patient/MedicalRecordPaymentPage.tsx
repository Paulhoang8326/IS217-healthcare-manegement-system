import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { 
  ArrowLeft, Copy, Check, CheckCircle2, RefreshCw, 
  CreditCard, User, Calendar, FileText, Sparkles
} from 'lucide-react';
import { getPaymentRecords } from '../../services/paymentService';
import { getMedicalRecordById } from '../../services/medicalRecordService';

const MedicalRecordPaymentPage: React.FC = () => {
  const { medicalRecordId } = useParams<{ medicalRecordId: string }>();
  const navigate = useNavigate();
  const [paymentRecord, setPaymentRecord] = useState<any>(null);
  const [medicalRecord, setMedicalRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copiedText, setCopiedText] = useState<'amount' | 'content' | null>(null);
  const [pollingStatus, setPollingStatus] = useState<string>('waiting'); // 'waiting', 'success'

  useEffect(() => {
    if (medicalRecordId) {
      fetchBillingData();
    }
  }, [medicalRecordId]);

  // Polling payment record status every 3 seconds
  useEffect(() => {
    if (!medicalRecordId || pollingStatus === 'success') return;

    const interval = setInterval(async () => {
      try {
        const data = await getPaymentRecords({ medicalRecordId });
        if (data && data.length > 0) {
          const record = data[0];
          setPaymentRecord(record);
          if (record.paymentStatus === 'PAID') {
            setPollingStatus('success');
            clearInterval(interval);
            toast.success('Thanh toán thành công! Hệ thống đã ghi nhận.');
          }
        }
      } catch (err) {
        console.error('Polling error:', err);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [medicalRecordId, pollingStatus]);

  const fetchBillingData = async () => {
    try {
      setLoading(true);
      // Fetch billing payment record
      const records = await getPaymentRecords({ medicalRecordId });
      if (records && records.length > 0) {
        setPaymentRecord(records[0]);
        if (records[0].paymentStatus === 'PAID') {
          setPollingStatus('success');
        }
      }
      
      // Fetch medical record details
      const medData = await getMedicalRecordById(medicalRecordId);
      setMedicalRecord(medData);
    } catch (err: any) {
      console.error(err);
      toast.error('Không thể tải thông tin hóa đơn viện phí.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (text: string, type: 'amount' | 'content') => {
    navigator.clipboard.writeText(text);
    setCopiedText(type);
    toast.success('Đã sao chép vào bộ nhớ tạm!');
    setTimeout(() => setCopiedText(null), 2000);
  };


  if (loading) {
    return (
      <div className="min-h-[500px] flex flex-col items-center justify-center text-slate-500 gap-4">
        <RefreshCw className="animate-spin text-indigo-600" size={32} />
        <p className="text-sm font-semibold uppercase tracking-wider">Đang tải thông tin hóa đơn...</p>
      </div>
    );
  }

  if (!paymentRecord) {
    return (
      <div className="min-h-[500px] flex flex-col items-center justify-center text-slate-500 gap-4">
        <p className="text-base font-bold text-red-500">Không tìm thấy thông tin hóa đơn này!</p>
        <button onClick={() => navigate('/patient/payments')} className="px-4 py-2 bg-slate-900 text-white rounded-xl font-bold">
          Quay lại hóa đơn của tôi
        </button>
      </div>
    );
  }

  const price = Number(paymentRecord.totalPrice ?? medicalRecord?.totalPrice ?? 0);
  const transferContent = paymentRecord.requestCode || `MR-${medicalRecordId}`;
  const qrUrl = `https://img.vietqr.io/image/mbbank-0939083098-compact2.jpg?amount=${price}&addInfo=${transferContent}`;

  // Success view
  if (pollingStatus === 'success') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8 animate-in zoom-in-95 duration-300">
        <div className="bg-white rounded-3xl border border-slate-150 shadow-xl overflow-hidden relative">
          
          {/* Glowing Top Header */}
          <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-8 text-center text-white relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.1),transparent)]"></div>
            <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-white/30 shadow-lg animate-bounce">
              <CheckCircle2 size={36} className="text-white" />
            </div>
            <h2 className="text-2xl font-black tracking-tight flex items-center justify-center gap-2">
              Thanh Toán Thành Công!
              <Sparkles size={20} className="text-yellow-300 animate-pulse" />
            </h2>
            <p className="text-emerald-100 text-xs font-semibold tracking-wider uppercase mt-1">Hóa đơn đã được quyết toán</p>
          </div>

          {/* Details */}
          <div className="p-8 space-y-6">
            
            <div className="bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl p-6 text-center border border-slate-200/60 shadow-inner">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Mã số hóa đơn</span>
              <span className="text-2xl font-display font-black text-slate-900 tracking-tight block">
                {paymentRecord.requestCode}
              </span>
              <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-150 px-3 py-1 rounded-full inline-block mt-3 uppercase tracking-wider">
                Đã nhận: {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price)}
              </span>
            </div>

            <div className="space-y-3.5 text-sm font-semibold text-slate-700">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-450">Loại thanh toán:</span>
                <span className="text-slate-800 font-bold">Viện phí & Đơn thuốc</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-450">Bệnh nhân:</span>
                <span className="text-slate-800 font-bold">{medicalRecord?.patientName || "Bệnh nhân"}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-450">Chẩn đoán lâm sàng:</span>
                <span className="text-slate-800 font-bold">{medicalRecord?.clinicalConclusion || medicalRecord?.initialDiagnosis || "Chưa có chẩn đoán"}</span>
              </div>
              {medicalRecord?.doctorName && (
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-450">Bác sĩ điều trị:</span>
                  <span className="text-slate-800 font-bold">BS. {medicalRecord.doctorName}</span>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col gap-3">
              <button 
                onClick={() => navigate('/patient/payments')}
                className="w-full bg-slate-900 hover:bg-black text-white font-bold py-4 rounded-xl transition-all shadow-md active:scale-98 text-center text-sm uppercase tracking-wider"
              >
                QUAY LẠI DANH SÁCH HÓA ĐƠN
              </button>
            </div>

          </div>

        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 text-slate-800">
      
      {/* Back Button */}
      <button 
        onClick={() => navigate('/patient/payments')}
        className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600 transition-colors mb-6 group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-0.5 transition-transform" />
        Quay lại danh sách hóa đơn
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Column (5/12): VietQR image & loading status */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <div className="bg-white rounded-3xl border border-slate-150 shadow-sm p-6 flex flex-col items-center">
            
            <div className="flex items-center gap-2 mb-4 self-start">
              <div className="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-ping"></div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Đang chờ quét mã...</span>
            </div>

            {/* QR Image Frame */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 flex items-center justify-center relative overflow-hidden w-full aspect-square group shadow-inner">
              <img 
                src={qrUrl} 
                alt="VietQR Payment Code" 
                className="max-h-full max-w-full rounded-lg transition-transform group-hover:scale-[1.02] duration-300"
              />
            </div>

            <p className="text-[10px] text-slate-400 font-medium text-center mt-4">
              Sử dụng App Ngân hàng bất kỳ (MBBank, Vietcombank, Techcombank, ...) để quét mã VietQR tự động điền thông tin chuyển khoản.
            </p>

          </div>



        </div>

        {/* Right Column (7/12): Details & manual transfer steps */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <div className="bg-white rounded-3xl border border-slate-150 shadow-sm p-8 flex flex-col">
            
            <h3 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2 mb-6 border-b border-slate-100 pb-4">
              <CreditCard size={18} className="text-indigo-600" />
              Chi Tiết Thanh Toán viện phí
            </h3>

            {/* Value cards for copying */}
            <div className="space-y-4 mb-6">
              
              <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl flex justify-between items-center">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-0.5">Số tiền chuyển khoản</p>
                  <p className="text-xl font-black text-indigo-600 leading-none">
                    {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price)}
                  </p>
                </div>
                <button 
                  onClick={() => handleCopy(price.toString(), 'amount')}
                  className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:border-indigo-200 transition-all shadow-sm"
                >
                  {copiedText === 'amount' ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                </button>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl flex justify-between items-center">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-0.5">Nội dung ghi chú chuyển khoản</p>
                  <p className="text-base font-black text-slate-800 leading-none tracking-wide">{transferContent}</p>
                </div>
                <button 
                  onClick={() => handleCopy(transferContent, 'content')}
                  className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:border-indigo-200 transition-all shadow-sm"
                >
                  {copiedText === 'content' ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                </button>
              </div>

            </div>

            {/* General record summary */}
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 leading-none">Tóm tắt hóa đơn</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-semibold text-slate-600 mb-6 bg-slate-50/50 p-4 rounded-2xl border border-slate-100">
              
              <div className="flex items-center gap-2">
                <FileText size={14} className="text-slate-400" />
                <span className="text-slate-500">Loại dịch vụ:</span>
                <span className="text-slate-800 font-bold">Viện phí & Đơn thuốc</span>
              </div>

              <div className="flex items-center gap-2">
                <User size={14} className="text-slate-400" />
                <span className="text-slate-500">Bệnh nhân:</span>
                <span className="text-slate-800 font-bold">{medicalRecord?.patientName || "Bệnh nhân"}</span>
              </div>

              {medicalRecord?.doctorName && (
                <div className="flex items-center gap-2">
                  <User size={14} className="text-slate-400" />
                  <span className="text-slate-500">Bác sĩ điều trị:</span>
                  <span className="text-slate-800 font-bold">BS. {medicalRecord.doctorName}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <Calendar size={14} className="text-slate-400" />
                <span className="text-slate-500">Ngày phát hành:</span>
                <span className="text-slate-800 font-bold">{medicalRecord?.createdAt ? new Date(medicalRecord.createdAt).toLocaleDateString('vi-VN') : "Hôm nay"}</span>
              </div>

            </div>

            {/* Polling loading indicator */}
            <div className="bg-indigo-50/50 border border-indigo-100 rounded-2xl p-4 flex items-center gap-3">
              <RefreshCw className="animate-spin text-indigo-600" size={16} />
              <p className="text-[11px] font-bold text-indigo-950 leading-snug">
                Hệ thống đang tự động kiểm tra trạng thái thanh toán thông qua SePay Webhook mỗi 3 giây. Trạng thái sẽ lập tức chuyển thành "Thành công" khi có thông tin chuyển khoản khớp lệnh.
              </p>
            </div>

          </div>
        </div>

      </div>

    </div>
  );
};

export default MedicalRecordPaymentPage;
