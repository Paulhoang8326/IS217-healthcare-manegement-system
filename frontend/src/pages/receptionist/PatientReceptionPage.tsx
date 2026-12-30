import { useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  CalendarDays, ChevronLeft, ChevronRight, DoorOpen, LoaderCircle, RefreshCcw, Search, UserCheck,
} from 'lucide-react';
import { useAppointmentList, type Appointment } from '../../hooks/useAppointmentList';
import { checkInAppointment } from '../../services/scheduleService';
import { toLocalDateString } from '../../utils/date';
import { formatAppointmentDate } from '../../utils/formatAppointmentDate';

const control = 'h-11 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 shadow-sm focus-visible:outline-primary';
const iconButton = 'flex size-11 shrink-0 items-center justify-center text-slate-500 hover:bg-primary/5 hover:text-primary focus-visible:outline-primary';

function normalizeSearch(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('đ', 'd');
}

export default function PatientReceptionPage() {
  const { appointments, loading, failed, refresh, applyAppointment } = useAppointmentList('reception');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [shift, setShift] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [checkingIn, setCheckingIn] = useState<number | null>(null);

  const today = toLocalDateString();
  const date = selectedDate ?? today;
  const isToday = date === today;
  const query = normalizeSearch(searchTerm);
  const rows = appointments.filter(app =>
    app.scheduleDate === date && app.status === 'CONFIRMED' && app.paymentStatus === 'PAID' && !app.checkedInAt &&
    (!shift || app.shift === shift) &&
    (!query || normalizeSearch(app.patientName ?? '').includes(query) || app.appointmentCode?.toLowerCase().includes(query))
  );

  function moveDay(delta: number) {
    const next = new Date(date + 'T12:00:00');
    next.setDate(next.getDate() + delta);
    setSelectedDate(toLocalDateString(next));
  }

  async function handleCheckIn(app: Appointment) {
    if (checkingIn !== null || failed || app.scheduleDate !== toLocalDateString()) return;
    setCheckingIn(app.appointmentId);
    try {
      const updated = await checkInAppointment(app.appointmentId);
      applyAppointment(updated);
      toast.success(`Đã tiếp nhận ${app.patientName || 'bệnh nhân'}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tiếp nhận bệnh nhân. Vui lòng thử lại.');
      refresh();
    } finally {
      setCheckingIn(null);
    }
  }

  return (
    <section className="animate-fade-in space-y-5 pb-4" aria-label="Danh sách chờ tiếp nhận">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center gap-2 lg:w-auto">
          <div className="flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-white shadow-sm">
            <button type="button" aria-label="Ngày trước" className={`${iconButton} rounded-l-xl`} onClick={() => moveDay(-1)}>
              <ChevronLeft size={18} />
            </button>
            <label className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-2 border-x border-slate-200 px-1 text-sm font-bold text-slate-800 focus-within:ring-2 focus-within:ring-primary lg:w-44">
              <CalendarDays size={17} className="hidden text-primary min-[375px]:block" />
              {formatAppointmentDate(date)}
              <input
                aria-label="Chọn ngày khám"
                type="date"
                className="absolute inset-0 h-full w-full cursor-pointer bg-white px-1 opacity-0 focus-visible:opacity-100"
                value={date}
                onClick={event => event.currentTarget.showPicker?.()}
                onChange={event => setSelectedDate(event.target.value || null)}
              />
            </label>
            <button type="button" aria-label="Ngày sau" className={`${iconButton} rounded-r-xl`} onClick={() => moveDay(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
          <button type="button" className={`${control} shrink-0 px-3 !text-primary hover:border-primary`} onClick={() => setSelectedDate(null)}>
            Hôm nay
          </button>
        </div>
        <div className="flex w-full items-center gap-2 lg:ml-auto lg:w-auto lg:min-w-80 lg:flex-1 lg:max-w-lg">
          <label className="relative min-w-0 flex-1">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Tìm tên bệnh nhân hoặc mã lịch hẹn"
              placeholder="Tìm bệnh nhân…"
              value={searchTerm}
              onChange={event => setSearchTerm(event.target.value)}
              className={`${control} w-full pl-9 pr-2 placeholder:font-medium`}
            />
          </label>
          <select aria-label="Lọc ca khám" className={`${control} px-1 sm:px-3`} value={shift} onChange={event => setShift(event.target.value)}>
            <option value="">Tất cả ca</option>
            <option value="MORNING">Ca sáng</option>
            <option value="AFTERNOON">Ca chiều</option>
          </select>
          <button type="button" aria-label="Làm mới danh sách tiếp nhận" className={`${control} ${iconButton}`} onClick={refresh}>
            <RefreshCcw size={17} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {failed && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          Chưa thể xác minh danh sách tiếp nhận. Vui lòng làm mới trước khi tiếp nhận bệnh nhân.
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900" aria-live="polite">
            Chờ tiếp nhận
            {!loading && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary">{rows.length}</span>}
          </h2>
          {!isToday && <span className="text-xs font-semibold text-slate-500">Chỉ xem · {formatAppointmentDate(date)}</span>}
        </div>
        {loading || rows.length === 0 ? (
          <p role="status" className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500">
            {loading ? 'Đang tải danh sách…' : failed ? 'Không tải được danh sách.'
              : query || shift ? 'Không có bệnh nhân phù hợp với bộ lọc.' : 'Không có bệnh nhân chờ tiếp nhận trong ngày này.'}
          </p>
        ) : (
          <table className="block w-full text-left text-sm md:table" aria-label="Bệnh nhân chờ tiếp nhận">
            <thead className="hidden border-y border-slate-100 bg-slate-50 text-xs text-slate-600 md:table-header-group">
              <tr>
                <th scope="col" className="px-6 py-3">Phòng</th>
                <th scope="col" className="px-3 py-3">Bệnh nhân</th>
                <th scope="col" className="px-3 py-3">Bác sĩ</th>
                {isToday && <th scope="col" className="px-6 py-3 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="block divide-y divide-slate-100 border-t border-slate-100 md:table-row-group md:border-none">
              {rows.map(app => (
                <tr key={app.appointmentId} className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 px-4 py-3 hover:bg-primary/[0.025] md:table-row">
                  <td className="col-start-1 row-start-2 text-xs font-semibold text-slate-600 md:px-6 md:py-3 md:text-sm">
                    <span className="flex items-center gap-1.5">
                      <DoorOpen size={16} className="hidden text-slate-400 md:block" />
                      <span className="md:hidden">Phòng</span>{app.roomCode || '—'}
                    </span>
                  </td>
                  <td className="col-start-1 row-start-1 break-words font-bold text-slate-900 md:px-3 md:py-3">
                    {app.patientName || 'Chưa có tên'}
                  </td>
                  <td className="col-start-1 row-start-3 text-xs text-slate-600 md:px-3 md:py-3 md:text-sm">
                    <span className="md:hidden">BS. </span>{app.doctorName || 'Chưa phân công'}
                  </td>
                  {isToday && (
                    <td className="col-start-2 row-span-3 row-start-1 md:px-6 md:py-3">
                      <button
                        type="button"
                        disabled={failed || checkingIn !== null}
                        aria-label={`Tiếp nhận ${app.patientName || 'bệnh nhân'}`}
                        onClick={() => handleCheckIn(app)}
                        className="ml-auto flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50 sm:px-5 sm:text-sm"
                      >
                        {checkingIn === app.appointmentId ? <LoaderCircle size={16} className="animate-spin" /> : <UserCheck size={16} />}
                        Tiếp nhận
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
