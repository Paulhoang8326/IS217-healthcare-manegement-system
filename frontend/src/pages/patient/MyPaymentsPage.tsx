import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { 
  CreditCard, Calendar, FileText, CheckCircle2, 
  AlertCircle, RefreshCw, ArrowRight, Clock 
} from 'lucide-react';
import { getPaymentRecords } from '../../services/paymentService';
import { getAppointments } from '../../services/appointmentService';

const MyPaymentsPage: React.FC = () => {
  const navigate = useNavigate();
  const [payments, setPayments] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'UNPAID' | 'PAID' | 'CANCELLED'>('UNPAID');

  useEffect(() => {
    fetchPayments();
  }, []);

  // Listen to global WebSocket updates from NotificationContext
  useEffect(() => {
    const handleWsUpdate = (event: any) => {
      const message = event.detail;
      if (message && (message.type === 'PAYMENT_UPDATE' || message.type === 'APPOINTMENT_UPDATE')) {
        if (message.type === 'PAYMENT_UPDATE') {
          setPayments(prev => prev.map(p => {
            if (p.paymentRecordId === message.paymentRecordId) {
              toast.success(`Hóa đơn ${p.requestCode} đã được cập nhật trạng thái mới!`);
              return {
                ...p,
                paymentStatus: message.paymentStatus || p.paymentStatus,
                receivedAmount: message.receivedAmount !== undefined ? message.receivedAmount : p.receivedAmount
              };
            }
            return p;
          }));
        } else if (message.type === 'APPOINTMENT_UPDATE') {
          // Update corresponding appointment
          setAppointments(prev => prev.map(app => {
            const appId = app.appointmentId || app.id;
            if (appId === message.appointmentId) {
              return {
                ...app,
                status: message.status || app.status
              };
            }
            return app;
          }));
          // Also trigger reload to ensure all data is in sync
          fetchPayments();
        }
      }
    };

    window.addEventListener('ws-update', handleWsUpdate);
    return () => {
      window.removeEventListener('ws-update', handleWsUpdate);
    };
  }, []);

  const fetchPayments = async () => {
    try {
      setLoading(true);
      const [paymentsData, appointmentsData] = await Promise.all([
        getPaymentRecords(),
        getAppointments().catch(() => [])
      ]);
      setPayments(paymentsData || []);
      setAppointments(appointmentsData || []);
    } catch (err: any) {
      console.error(err);
      toast.error('Không thể tải danh sách hóa đơn của bạn.');
    } finally {
      setLoading(false);
    }
  };

  // Filter payments by active tab
  const filteredPayments = payments.filter(p => {
    const linkedApp = p.appointmentId ? appointments.find(app => (app.appointmentId || app.id) === p.appointmentId) : null;
    const isAppCancelledOrExpired = linkedApp && (linkedApp.status === 'CANCELLED' || linkedApp.status === 'PAYMENT_EXPIRED');

    const resolvedStatus = isAppCancelledOrExpired 
      ? 'CANCELLED' 
      : (p.paymentStatus === 'EXPIRED' || p.paymentStatus === 'PAYMENT_EXPIRED')
      ? 'CANCELLED'
      : p.paymentStatus;

    if (activeTab === 'UNPAID') {
      return resolvedStatus === 'UNPAID' || resolvedStatus === 'PARTIAL';
    } else if (activeTab === 'PAID') {
      return resolvedStatus === 'PAID';
    } else {
      return resolvedStatus === 'CANCELLED';
    }
  });

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 text-slate-800">
      
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Thanh toán của tôi</h2>
          <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider mt-1">
            Theo dõi, quản lý và thanh toán các hóa đơn dịch vụ y tế của bạn
          </p>
        </div>
        <button 
          onClick={fetchPayments} 
          disabled={loading}
          className="flex items-center justify-center gap-2 self-start md:self-auto px-4 py-2 border border-slate-200 hover:border-indigo-500 rounded-xl text-xs font-bold text-slate-600 hover:text-indigo-650 bg-white shadow-sm active:scale-98 transition-all disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Làm mới
        </button>
      </div>

      {/* Premium Tab Buttons */}
      <div className="flex border-b border-slate-100 mb-6 gap-2">
        <button
          onClick={() => setActiveTab('UNPAID')}
          className={`pb-4 px-4 text-xs font-bold uppercase tracking-wider transition-all relative ${
            activeTab === 'UNPAID' 
              ? 'text-indigo-650 font-black' 
              : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          Hóa đơn chờ thanh toán
          {activeTab === 'UNPAID' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600 rounded-full"></div>
          )}
        </button>
        <button
          onClick={() => setActiveTab('PAID')}
          className={`pb-4 px-4 text-xs font-bold uppercase tracking-wider transition-all relative ${
            activeTab === 'PAID' 
              ? 'text-indigo-650 font-black' 
              : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          Lịch sử đã thanh toán
          {activeTab === 'PAID' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600 rounded-full"></div>
          )}
        </button>
        <button
          onClick={() => setActiveTab('CANCELLED')}
          className={`pb-4 px-4 text-xs font-bold uppercase tracking-wider transition-all relative ${
            activeTab === 'CANCELLED' 
              ? 'text-indigo-650 font-black' 
              : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          Đã hủy / Hết hạn
          {activeTab === 'CANCELLED' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600 rounded-full"></div>
          )}
        </button>
      </div>

      {loading ? (
        <div className="min-h-[300px] flex flex-col items-center justify-center text-slate-400 gap-3">
          <RefreshCw className="animate-spin text-indigo-650" size={32} />
          <p className="text-xs font-bold uppercase tracking-wider">Đang tải hóa đơn...</p>
        </div>
      ) : filteredPayments.length === 0 ? (
        <div className="min-h-[250px] bg-slate-50/50 border border-slate-150 border-dashed rounded-3xl flex flex-col items-center justify-center text-slate-400 p-8 text-center">
          <CreditCard size={40} className="opacity-30 mb-3" />
          <p className="font-bold text-sm text-slate-600">Không tìm thấy hóa đơn nào</p>
          <p className="text-xs text-slate-400 mt-1 max-w-sm font-semibold">
            {activeTab === 'UNPAID' 
              ? 'Tuyệt vời! Bạn không có hóa đơn chờ thanh toán nào.' 
              : activeTab === 'PAID'
              ? 'Bạn chưa thực hiện giao dịch thanh toán nào trước đây.'
              : 'Bạn không có hóa đơn nào bị hủy hoặc hết hạn.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredPayments.map((p) => {
            const isAppointment = p.appointmentId != null;
            
            const linkedApp = p.appointmentId ? appointments.find(app => (app.appointmentId || app.id) === p.appointmentId) : null;
            const isAppCancelled = linkedApp && linkedApp.status === 'CANCELLED';
            const isAppExpired = linkedApp && linkedApp.status === 'PAYMENT_EXPIRED';

            const displayStatus = isAppCancelled 
              ? 'CANCELLED' 
              : isAppExpired 
              ? 'PAYMENT_EXPIRED' 
              : p.paymentStatus;

            const isExpired = displayStatus === 'EXPIRED' || displayStatus === 'PAYMENT_EXPIRED';
            
            return (
              <div 
                key={p.paymentRecordId}
                className={`bg-white rounded-3xl border shadow-sm p-6 hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between ${
                  isExpired ? 'border-red-300 ring-1 ring-red-50' : 'border-slate-150'
                }`}
              >
                {/* Header Row: Type Badge + Date */}
                <div className="flex justify-between items-start mb-4">
                  <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 ${
                    isAppointment 
                      ? 'bg-indigo-50 border-indigo-100 text-indigo-700' 
                      : 'bg-emerald-50 border-emerald-100 text-emerald-700'
                  }`}>
                    {isAppointment ? <Calendar size={12} /> : <FileText size={12} />}
                    {isAppointment ? 'Đặt lịch khám' : 'Đơn thuốc & Dịch vụ'}
                  </span>
                  
                  <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                    <Clock size={12} />
                    {formatDate(p.createdAt)}
                  </span>
                </div>

                {/* Details Section */}
                <div className="mb-5">
                  <h4 className="text-xs font-black text-slate-450 uppercase tracking-widest leading-none mb-1">Mã hóa đơn</h4>
                  <p className="text-base font-black text-slate-900 tracking-tight mb-3">
                    {p.requestCode}
                  </p>

                  <div className="bg-slate-50/50 border border-slate-100 rounded-2xl p-4 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-[9px] font-black text-slate-450 uppercase tracking-wider mb-0.5">Tổng số tiền</p>
                      <p className="font-bold text-slate-800 text-sm">{formatCurrency(p.totalPrice)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-black text-slate-450 uppercase tracking-wider mb-0.5">Đã thanh toán</p>
                      <p className={`font-bold text-sm ${p.receivedAmount > 0 ? 'text-emerald-600' : 'text-slate-500'}`}>
                        {formatCurrency(p.receivedAmount)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer Action row */}
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4 mt-auto">
                  {/* Status Badge */}
                  <div>
                    {displayStatus === 'PAID' ? (
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 bg-emerald-50 border border-emerald-100 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                        <CheckCircle2 size={12} />
                        Đã thanh toán
                      </span>
                    ) : displayStatus === 'PARTIAL' ? (
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 bg-amber-50 border border-amber-100 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                        <AlertCircle size={12} />
                        Một phần
                      </span>
                    ) : displayStatus === 'CANCELLED' ? (
                      <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 bg-rose-50 border border-rose-100 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                        <AlertCircle size={12} />
                        Đã hủy
                      </span>
                    ) : isExpired ? (
                      <span className="text-[10px] font-black uppercase tracking-wider text-red-600 bg-red-50 border border-red-300 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                        <AlertCircle size={12} />
                        Đã hết hạn
                      </span>
                    ) : (
                      <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 bg-rose-50 border border-rose-100 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                        <AlertCircle size={12} />
                        Chưa thanh toán
                      </span>
                    )}
                  </div>

                  {/* Pay button */}
                  {(displayStatus === 'UNPAID' || displayStatus === 'PARTIAL') && (
                    <button
                      onClick={() => {
                        if (isAppointment) {
                          navigate(`/patient/payment/${p.appointmentId}`);
                        } else {
                          navigate(`/patient/payment/record/${p.medicalRecordId}`);
                        }
                      }}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all shadow-sm shadow-indigo-100 flex items-center gap-1.5 active:scale-98 group"
                    >
                      Thanh toán VietQR
                      <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  )}
                </div>

              </div>
            );
          })}
        </div>
      )}

    </div>
  );
};

export default MyPaymentsPage;
