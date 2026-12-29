import { useEffect, useState } from 'react';
import { Box, Info, CalendarDays, MapPin, Clock3, Check, ChevronRight, Stethoscope } from 'lucide-react';
import type { Answer } from './assistant';

const price = (amount: number) => amount.toLocaleString('vi-VN') + ' ₫';
const date = (day: string) => day.split('-').reverse().join('/');

export function Divider({ children, hint }: { children: string; hint: string }) {
  return <div className="bc-divider" role="status" title={hint}>
    <Box size={16} strokeWidth={1.6}/><span>{children}</span>
    <Info size={13} aria-label={hint}/>
  </div>;
}

function Payment({ booking }: { booking: NonNullable<Answer['appointment']> }) {
  const [now, setNow] = useState(Date.now);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { appointmentCode, paymentExpiresAtIso, expectedPaymentAmount, paymentAccountNumber } = booking;
  const seconds = paymentExpiresAtIso ? Math.ceil((Date.parse(paymentExpiresAtIso) - now) / 1000) : 0;
  const bank = import.meta.env.VITE_SEPAY_BANK?.trim();
  const account = paymentAccountNumber;
  const qr = bank && account && expectedPaymentAmount > 0 && !failed
    ? 'https://img.vietqr.io/image/' + encodeURIComponent(bank) + '-' + encodeURIComponent(account)
      + '-compact2.jpg?' + new URLSearchParams({ amount: String(expectedPaymentAmount), addInfo: appointmentCode })
    : null;
  return <div className="bc-card bc-payment">
    <strong>{price(expectedPaymentAmount)}</strong>
    {seconds > 0 ? <>
      <span><Clock3 size={14}/> Còn {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} để thanh toán</span>
      {qr ? <>
        <img width="200" src={qr} referrerPolicy="no-referrer" alt="Mã QR thanh toán lịch khám" onError={() => setFailed(true)}/>
        <small>{bank} · {account}</small>
        <small>Nội dung chuyển khoản · {appointmentCode}</small>
      </> : <small>QR chưa khả dụng. Vui lòng liên hệ cơ sở khám để được hỗ trợ thanh toán.</small>}
      <small>Tự động kiểm tra thanh toán</small>
    </> : <small>Đang kiểm tra hạn giữ chỗ với HMS…</small>}
  </div>;
}

type Props = { answer: Answer; current: boolean; send: (message: string) => void; close: () => void };

export function ChatAnswer({ answer, current, send, close }: Props) {
  const { status, schedules, specialties, draft, appointment, message } = answer;
  const slot = schedules[0];
  const preview = status === 'AWAITING_CONFIRMATION' && draft && slot;
  const name = draft?.patientName.trim();
  const quickReplies = answer.retryRecommendation ? ['Thử gợi ý lại', 'Chọn chuyên khoa']
    : status === 'ASK_SYMPTOMS' ? (draft?.suggestedSymptoms
      ? ['Giữ triệu chứng', 'Nhập lại', 'Hủy'] : ['Không có triệu chứng', 'Hủy'])
    : status === 'ASK_REASON' ? ['Sửa triệu chứng', 'Hủy'] : [];
  const choices = specialties?.map(item => item.specialtyName) ?? answer.branches;
  const cards = status === 'FOUND';
  const prompt = cards || choices.length ? message.split('\n')[0] : message;
  const pending = status === 'PENDING_PAYMENT' || status === 'APPOINTMENT_CREATED';
  return <div className="bc-answer">
    {preview && answer.previewNote && <p className="bc-bubble">{answer.previewNote}</p>}
    {preview ? <div className="bc-card bc-preview">
      <strong><Stethoscope size={17}/> Kiểm tra lịch khám</strong>
      {name && !/^chưa cập nhật$/i.test(name) && <b>{name}</b>}
      <span>{slot.specialtyName} · BS. {slot.doctorName}</span>
      <span>{date(slot.scheduleDate)} · {slot.shiftStartTime} – {slot.shiftEndTime}</span>
      <span>{[slot.branchName, slot.roomCode && 'Phòng ' + slot.roomCode].filter(Boolean).join(' · ')}</span>
      <p>Triệu chứng · {draft.initialSymptoms}</p>
      <p>Lý do · {draft.visitReason}</p>
      <strong>{draft.feeName}<b>{price(draft.feePrice)}</b></strong>
      {current && <>
        <small>Chưa giữ chỗ. Xác nhận để tạo lịch khám.</small>
        <button className="bc-primary" onClick={() => send('Xác nhận')}><Check size={16}/> Xác nhận đặt lịch</button>
        <div className="bc-options">{['Sửa triệu chứng','Sửa lý do','Hủy'].map(label =>
          <button key={label} onClick={() => send(label)}>{label}</button>)}</div>
      </>}
    </div> : <p className="bc-bubble">{prompt}</p>}
    {current && quickReplies.length > 0 && <div className="bc-options">
      {quickReplies.map(label => <button key={label} onClick={() => send(label)}>{label}</button>)}
    </div>}
    {choices.length > 0 && <div className="bc-options">{choices.map((label, i) =>
      <button key={i} disabled={!current} onClick={() => send(specialties ? 'Chọn khoa ' + (i + 1) : label)}>
        <span>{i + 1}</span>{label}
      </button>)}</div>}
    {cards && schedules.map((s, i) =>
      <button className="bc-card bc-slot" key={s.doctorScheduleId} disabled={!current} onClick={() => send('Chọn ca ' + (i + 1))}>
        <strong>{i + 1}. BS. {s.doctorName}{current && <ChevronRight size={17}/>}</strong>
        <span>{s.specialtyName}</span>
        <span><CalendarDays size={14}/>{date(s.scheduleDate)} · {s.shiftStartTime} – {s.shiftEndTime}</span>
        <span><MapPin size={14}/>{[s.branchName,s.roomCode && 'Phòng ' + s.roomCode].filter(Boolean).join(' · ')}</span>
      </button>)}
    {current && pending && appointment && <Payment booking={appointment}/>}
    {current && status === 'PAYMENT_EXPIRED' && <div className="bc-options">
      <button onClick={() => send('Tìm lại')}>Tìm lại ca tương tự</button>
      <button onClick={close}>Kết thúc phiên</button>
    </div>}
  </div>;
}
