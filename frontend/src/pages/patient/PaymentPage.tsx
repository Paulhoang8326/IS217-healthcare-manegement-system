import { formatAppointmentDate } from '../../utils/formatAppointmentDate';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { 
  ArrowLeft, Copy, Check, CheckCircle2, RefreshCw, 
  CreditCard, Clock, User, Calendar, Building, Sparkles
} from 'lucide-react';
import { getAppointmentById } from '../../services/scheduleService';

import { paymentView, watchPaymentExpiry } from './paymentView';

const PaymentPage: React.FC = () => {
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const navigate = useNavigate();
  const [appointment, setAppointment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copiedText, setCopiedText] = useState<'amount' | 'content' | null>(null);
  const [pollingStatus, setPollingStatus] = useState('waiting');
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const expiry = watchPaymentExpiry(() => {
      setPollingStatus(current => current === 'waiting' ? 'verifying' : current);
    });
    document.addEventListener('visibilitychange', expiry.check);
    window.addEventListener('pageshow', expiry.check);
    let timer: number | undefined;
    let failures = 0;
    const deadline = Date.now() + (30 + 1) * 60_000; // Reservation plus webhook grace period.
    setLoading(true);
    setPollingStatus('waiting');
    setAppointment(null);

    async function poll() {
      try {
        const data = await getAppointmentById(appointmentId, controller.signal);
        if (controller.signal.aborted) return;
        if (!data?.status) throw new Error('Missing appointment status');
        failures = 0;
        setAppointment(data);
        setLoading(false);
        const view = paymentView(data);
        const state = view === 'waiting' ? expiry.update(data.paymentExpiresAt) : view;
        setPollingStatus(state);
        if (!['waiting', 'processing', 'verifying'].includes(state)) return;
      } catch {
        if (controller.signal.aborted) return;
        expiry.check();
        if (++failures >= 3) {
          setLoading(false);
          setPollingStatus('unavailable');
          return;
        }
      }
      if (Date.now() >= deadline) {
        setLoading(false);
        setPollingStatus('unavailable');
        return;
      }
      timer = window.setTimeout(poll, 3000 * Math.max(1, failures));
    }

    void poll();
    return () => {
      controller.abort();
      expiry.stop();
      document.removeEventListener('visibilitychange', expiry.check);
      window.removeEventListener('pageshow', expiry.check);
      window.clearTimeout(timer);
    };
  }, [appointmentId, attempt]);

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
        <p className="text-sm font-semibold uppercase tracking-wider">Đang tải thông tin thanh toán...</p>
      </div>
    );
  }

  const price = Number(appointment?.expectedPaymentAmount ?? appointment?.feePrice);
  if (!appointment || !['waiting', 'success'].includes(pollingStatus) ||
      (pollingStatus === 'waiting' && !(Number.isFinite(price) && price > 0))) {
    const messages: Record<string, string> = {
      verifying: 'Đã hết hạn chuyển khoản. Hệ thống đang kiểm tra kết quả cuối cùng.',
      processing: 'Đã nhận giao dịch. Hệ thống đang đối soát khoản thanh toán.',
      expired: 'Đã hết thời gian giữ chỗ. Lịch khám chưa được xác nhận.',
      cancelled: 'Lịch khám đã bị hủy.',
      refund: 'Khoản thanh toán đang chờ hoàn tiền.',
      refunded: 'Khoản thanh toán đã được hoàn lại.',
    };
    return (
      <div role="status" className="min-h-[500px] flex flex-col items-center justify-center text-center gap-4">
        <p className="font-bold">{messages[pollingStatus] ?? 'Chưa thể xác minh thông tin thanh toán.'}</p>
        <p>Nếu đã chuyển tiền, vui lòng không chuyển lại. Hãy giữ biên lai và liên hệ phòng khám nếu cần đối soát.</p>
        {!['processing', 'verifying'].includes(pollingStatus) && (
          <button onClick={() => retry(n => n + 1)} className="text-indigo-700 font-bold">Kiểm tra lại</button>
        )}
        <button onClick={() => navigate('/patient/appointments')}>Xem lịch khám</button>
      </div>
    );
  }

  const transferContent = `DK${appointmentId}`;
  const qrUrl = `https://img.vietqr.io/image/mbbank-0939083098-compact2.jpg?amount=${price}&addInfo=${transferContent}`;

  // Success view
  if (pollingStatus === 'success') {
    const queueNo = appointment.queueNum || appointment.queueNumber || appointment.number || appointment.queueNo || appointment.sequenceNumber || "05";
    return (
      <div className="max-w-2xl mx-auto px-4 py-8 animate-in zoom-in-95 duration-300">
        <div className="bg-white rounded-3xl border border-slate-150 shadow-xl overflow-hidden relative">
          
          {/* Confetti Glowing Top Header */}
          <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-8 text-center text-white relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.1),transparent)]"></div>
            <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-white/30 shadow-lg animate-bounce">
              <CheckCircle2 size={36} className="text-white" />
            </div>
            <h2 className="text-2xl font-black tracking-tight flex items-center justify-center gap-2">
              Thanh Toán Thành Công!
              <Sparkles size={20} className="text-yellow-300 animate-pulse" />
            </h2>
            <p className="text-emerald-100 text-xs font-semibold tracking-wider uppercase mt-1">Đã kết nối với Cổng SePay Clinic</p>
          </div>

          {/* Ticket Information Section */}
          <div className="p-8 space-y-6">
            
            {/* STT Number Card */}
            <div className="bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl p-6 text-center border border-slate-200/60 shadow-inner relative">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Số thứ tự khám của bạn</span>
              <span className="text-6xl font-display font-black text-slate-900 tracking-tight drop-shadow-sm block">
                {String(queueNo).padStart(2, '0')}
              </span>
              <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-150 px-3 py-1 rounded-full inline-block mt-3 uppercase tracking-wider">
                Vui lòng chuẩn bị đến lượt
              </span>
            </div>

            {/* General appointment summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm font-semibold text-slate-700">
              
              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
                  <User size={18} />
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider leading-none mb-0.5">Bệnh nhân</p>
                  <p className="text-slate-800 leading-tight font-bold">{appointment.patientFullName || appointment.patientName || "Hồ sơ Bệnh nhân"}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
                  <Building size={18} />
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider leading-none mb-0.5">Chuyên khoa & Phòng</p>
                  <p className="text-slate-800 leading-tight font-bold">
                    {appointment.specialtyName || appointment.feeName || "Khoa khám bệnh"} - Phòng {appointment.roomCode || "01"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
                  <User size={18} className="text-indigo-600" />
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider leading-none mb-0.5">Bác sĩ phụ trách</p>
                  <p className="text-slate-800 leading-tight font-bold">BS. {appointment.doctorName || "Đang phân công"}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
                  <Calendar size={18} />
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider leading-none mb-0.5">Ngày & Ca khám</p>
                  <p className="text-slate-800 leading-tight font-bold">
                    {formatAppointmentDate(appointment.scheduleDate)} ({appointment.shift === 'MORNING' ? 'Ca Sáng' : 'Ca Chiều'})
                  </p>
                </div>
              </div>

            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col gap-3">
              <button 
                onClick={() => navigate('/patient/appointments')}
                className="w-full bg-slate-900 hover:bg-black text-white font-bold py-4 rounded-xl transition-all shadow-md shadow-slate-200 active:scale-98 text-center text-sm uppercase tracking-wider"
              >
                ĐI TỚI LỊCH HẸN CỦA TÔI
              </button>
            </div>

          </div>

        </div>
      </div>
    );
  }

  // Payment instruction view
  return (
    <div className="max-w-4xl mx-auto px-4 py-8 text-slate-800">
      
      {/* Back Button */}
      <button 
        onClick={() => navigate('/appointments')}
        className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600 transition-colors mb-6 group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-0.5 transition-transform" />
        Quay lại đặt lịch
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
              Chi Tiết Thanh Toán dịch vụ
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

            {/* General appointment summary */}
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 leading-none">Tóm tắt ca hẹn</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-semibold text-slate-600 mb-6 bg-slate-50/50 p-4 rounded-2xl border border-slate-100">
              
              <div className="flex items-center gap-2">
                <User size={14} className="text-slate-400" />
                <span className="text-slate-500">Bác sĩ:</span>
                <span className="text-slate-800 font-bold">BS. {appointment.doctorName || "Đang phân công"}</span>
              </div>

              <div className="flex items-center gap-2">
                <Building size={14} className="text-slate-400" />
                <span className="text-slate-500">Phòng:</span>
                <span className="text-slate-800 font-bold">Phòng {appointment.roomCode || "01"}</span>
              </div>

              <div className="flex items-center gap-2">
                <Calendar size={14} className="text-slate-400" />
                <span className="text-slate-500">Ngày khám:</span>
                <span className="text-slate-800 font-bold">{formatAppointmentDate(appointment.scheduleDate)}</span>
              </div>

              <div className="flex items-center gap-2">
                <Clock size={14} className="text-slate-400" />
                <span className="text-slate-500">Ca trực:</span>
                <span className="text-slate-800 font-bold">{appointment.shift === 'MORNING' ? 'Ca Sáng' : 'Ca Chiều'}</span>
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

export default PaymentPage;
