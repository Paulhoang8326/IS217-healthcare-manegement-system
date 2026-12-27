import { formatAppointmentDate } from '../../utils/formatAppointmentDate';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { 
  Calendar, Clock, User, Building, Trash2, CreditCard, RefreshCw
} from 'lucide-react';
import { getPatientMe } from '../../services/profileService';
import { getAppointments, cancelAppointment } from '../../services/appointmentService';
import { showConfirm } from '../../components/common/ConfirmModal';

const MyAppointmentsPage: React.FC = () => {
  const navigate = useNavigate();
  const [appointments, setAppointments] = useState<any[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'upcoming' | 'completed' | 'cancelled'>('upcoming');

  useEffect(() => {
    fetchProfileAndAppointments();
  }, []);

  // Listen to global WebSocket updates from NotificationContext
  useEffect(() => {
    if (!profile) return;

    const handleWsUpdate = (event: any) => {
      const message = event.detail;
      if (message && (message.type === 'QUEUE_UPDATE' || message.type === 'APPOINTMENT_UPDATE')) {
        setAppointments(prev => prev.map(app => {
          const appId = app.appointmentId || app.id;
          if (appId === message.appointmentId) {
            toast.success(`Lịch hẹn mã DK${appId} vừa được cập nhật trạng thái mới!`);
            return { 
              ...app, 
              status: message.status || app.status, 
              queueNum: message.queueNum !== undefined ? message.queueNum : (message.queueNumber !== undefined ? message.queueNumber : app.queueNum),
              queueNumber: message.queueNumber !== undefined ? message.queueNumber : app.queueNumber 
            };
          }
          return app;
        }));
      }
    };

    window.addEventListener('ws-update', handleWsUpdate);
    return () => {
      window.removeEventListener('ws-update', handleWsUpdate);
    };
  }, [profile]);

  const fetchProfileAndAppointments = async () => {
    try {
      setLoading(true);
      const patientMe = await getPatientMe();
      setProfile(patientMe);
      
      if (patientMe && patientMe.patientId) {
        const data = await getAppointments({ patientId: patientMe.patientId });
        // Handle unwrapped vs raw API response arrays
        const list = Array.isArray(data) ? data : (data.data || data.result || []);
        setAppointments(list);
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Không thể tải danh sách lịch hẹn.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async (id: number) => {
    const confirmCancel = await showConfirm(
      'Bạn có chắc chắn muốn hủy lịch hẹn khám này?',
      {
        title: 'Hủy lịch hẹn',
        confirmText: 'Hủy lịch',
        cancelText: 'Quay lại',
        type: 'danger',
      }
    );
    if (!confirmCancel) return;
    setCancellingId(id);
    try {
      await cancelAppointment(id);
      toast.success('Hủy lịch hẹn thành công!');
      
      // Update local state
      setAppointments(prev => prev.map(app => {
        const appId = app.appointmentId || app.id;
        if (appId === id) {
          return { ...app, status: 'CANCELLED' };
        }
        return app;
      }));
    } catch (err: any) {
      toast.error('Lỗi hủy lịch hẹn: ' + (err.response?.data?.message || err.message));
    } finally {
      setCancellingId(null);
    }
  };

  // Filter appointments based on status
  const upcomingAppointments = appointments.filter(app => {
    return app.status !== 'COMPLETED' && app.status !== 'CANCELLED' && app.status !== 'PAYMENT_EXPIRED';
  });

  const completedAppointments = appointments.filter(app => {
    return app.status === 'COMPLETED';
  });

  const cancelledAppointments = appointments.filter(app => {
    return app.status === 'CANCELLED' || app.status === 'PAYMENT_EXPIRED';
  });

  const displayList = 
    activeTab === 'upcoming' ? upcomingAppointments : 
    activeTab === 'completed' ? completedAppointments : 
    cancelledAppointments;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PENDING':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-50 text-amber-600 border border-amber-150">Chờ Thanh Toán</span>;
      case 'CONFIRMED':
      case 'PAID':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-600 border border-emerald-150">Đã Xác Nhận</span>;
      case 'CHECKED_IN':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-blue-50 text-blue-600 border border-blue-150">Đã Tiếp Nhận</span>;
      case 'IN_PROGRESS':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-600 border border-indigo-150">Đang Khám</span>;
      case 'COMPLETED':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">Đã Hoàn Thành</span>;
      case 'CANCELLED':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-rose-50 text-rose-600 border border-rose-150">Đã Hủy</span>;
      case 'PAYMENT_EXPIRED':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-red-50 text-red-600 border border-red-300">Đã Hết Hạn</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">{status}</span>;
    }
  };

  if (loading) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center text-slate-500 gap-4">
        <RefreshCw className="animate-spin text-indigo-600" size={32} />
        <p className="text-sm font-semibold uppercase tracking-wider">Đang tải lịch hẹn của bạn...</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto pb-8 text-slate-800 animate-fade-in">
      
      {/* Header */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-slate-900 flex items-center gap-2">
            Lịch Hẹn Của Tôi
          </h1>
        </div>
        <button 
          onClick={() => navigate('/appointments')}
          className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-indigo-100 transition-all active:scale-98"
        >
          Đặt lịch khám mới
        </button>
      </div>



      {/* Tabs Layout */}
      <div className="flex border-b border-slate-200 mb-6 gap-2">
        <button
          onClick={() => setActiveTab('upcoming')}
          className={`px-5 py-3.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
            activeTab === 'upcoming' 
              ? 'border-indigo-600 text-indigo-600' 
              : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Lịch Sắp Tới ({upcomingAppointments.length})
        </button>
        <button
          onClick={() => setActiveTab('completed')}
          className={`px-5 py-3.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
            activeTab === 'completed' 
              ? 'border-indigo-600 text-indigo-600' 
              : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Đã Hoàn Thành ({completedAppointments.length})
        </button>
        <button
          onClick={() => setActiveTab('cancelled')}
          className={`px-5 py-3.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
            activeTab === 'cancelled' 
              ? 'border-indigo-600 text-indigo-600' 
              : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Đã Hủy ({cancelledAppointments.length})
        </button>
      </div>

      {/* Appointment List */}
      {displayList.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-150 p-12 text-center flex flex-col items-center justify-center gap-4">
          <div className="w-16 h-16 rounded-full bg-slate-50 flex items-center justify-center text-slate-450">
            <Calendar size={28} />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-base">Không có ca khám nào</h3>
            <p className="text-xs text-slate-400 font-medium mt-1">Danh sách lịch hẹn trống trong danh mục này.</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {displayList.map(app => {
            const appId = app.appointmentId || app.id;
            const price = app.consultationFee?.price || 
                          app.fee?.price || 
                          app.consultationFeePrice || 
                          app.price || 
                          app.feePrice || 
                          150000;
            const isPending = app.status === 'PENDING';
            const canCancel = app.status === 'PENDING' || app.status === 'CONFIRMED' || app.status === 'PAID';
            const queueNo = app.queueNum || app.queueNumber || app.number || app.queueNo || app.sequenceNumber;

            return (
              <div 
                key={appId} 
                className="bg-white rounded-3xl border border-slate-150 shadow-sm overflow-hidden flex flex-col relative group hover:shadow-md hover:border-slate-200 transition-all duration-300"
              >
                {/* Glowing status bar */}
                <div className={`h-1.5 w-full ${
                  isPending ? 'bg-amber-400' : 
                  (app.status === 'CANCELLED' || app.status === 'PAYMENT_EXPIRED' ? 'bg-red-500' : 'bg-emerald-500')
                }`}></div>

                <div className="p-6 flex flex-col flex-1 gap-5">
                  
                  {/* Title Header */}
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <span className="text-[10px] text-slate-450 font-black tracking-widest uppercase block mb-0.5">Mã Lịch hẹn</span>
                      <h4 className="font-black text-slate-900 text-base leading-none">DK{appId}</h4>
                    </div>
                    {getStatusBadge(app.status)}
                  </div>

                  {/* STT and basic details */}
                  <div className="grid grid-cols-12 gap-4 items-center bg-slate-50 rounded-2xl p-4 border border-slate-100/60 shadow-inner">
                    <div className="col-span-8 space-y-2.5 text-xs font-semibold text-slate-650">
                      
                      <div className="flex items-center gap-2">
                        <Building size={14} className="text-slate-400" />
                        <span>Khoa: <strong className="text-slate-900">{app.specialtyName || app.feeName || 'Khám tổng quát'}</strong></span>
                      </div>

                      <div className="flex items-center gap-2">
                        <User size={14} className="text-slate-400" />
                        <span>Bác sĩ: <strong className="text-slate-900">BS. {app.doctorName || 'Đang phân công'}</strong></span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Clock size={14} className="text-slate-400" />
                        <span>Phòng: <strong className="text-slate-900">Phòng {app.roomCode || '01'}</strong></span>
                      </div>

                    </div>

                    {/* STT Glowing box */}
                    <div className="col-span-4 text-center border-l border-slate-200 pl-4">
                      <span className="text-[8px] font-black text-slate-450 uppercase tracking-widest block mb-0.5">Số Thứ Tự</span>
                      <span className="text-3xl font-display font-black text-slate-800 block">
                        {queueNo ? String(queueNo).padStart(2, '0') : '--'}
                      </span>
                    </div>
                  </div>

                  {/* Date, Shift, and price */}
                  <div className="grid grid-cols-2 gap-4 text-xs font-semibold text-slate-500 pt-1">
                    <div>
                      <p className="text-[9px] font-black tracking-wider text-slate-400 uppercase mb-0.5">Thời gian khám</p>
                      <p className="text-slate-700 font-bold flex items-center gap-1.5 mt-0.5">
                        <Calendar size={13} className="text-slate-400" />
                        {formatAppointmentDate(app.scheduleDate)} ({app.shift === 'MORNING' ? 'Sáng' : 'Chiều'})
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] font-black tracking-wider text-slate-400 uppercase mb-0.5">Phí tư vấn</p>
                      <p className="text-indigo-600 font-black text-sm leading-tight mt-0.5">
                        {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price)}
                      </p>
                    </div>
                  </div>

                  {/* CTAs */}
                  {activeTab === 'upcoming' && (isPending || canCancel) && (
                    <div className="flex gap-2 pt-4 border-t border-slate-100 mt-auto">
                      
                      {isPending && (
                        <button
                          onClick={() => navigate(`/patient/payment/${appId}`)}
                          className="flex-1 py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-sm shadow-amber-100"
                        >
                          <CreditCard size={14} />
                          Thanh Toán VietQR
                        </button>
                      )}

                      {canCancel && (
                        <button
                          onClick={() => handleCancel(appId)}
                          disabled={cancellingId === appId}
                          className="px-4 py-3 bg-slate-50 hover:bg-rose-50 border border-slate-200 hover:border-rose-150 text-slate-500 hover:text-rose-600 font-bold rounded-xl text-xs transition-all disabled:opacity-40"
                          title="Hủy lịch hẹn"
                        >
                          {cancellingId === appId ? '...' : <Trash2 size={14} />}
                        </button>
                      )}

                    </div>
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

export default MyAppointmentsPage;
