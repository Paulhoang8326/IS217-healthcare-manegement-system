import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Banknote, Check, CircleAlert, CircleCheck, ClipboardList, Clock3, History,
  PackageCheck, QrCode, RefreshCw, Stethoscope, UserRound,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { PaymentQr } from '../../components/PaymentQr';
import { getPrescriptions, dispensePrescription, getMedicineLots, recordPrescriptionCashPayment } from '../../services/prescriptionService';
import { getMedicalRecords } from '../../services/medicalRecordService';
import { getPatientById } from '../../services/patientService';
import { toLocalDateString } from '../../utils/date';
import { formatDate, formatPrice, isActive, requestError, type MedicineLot } from './inventory';
import { ReloadButton, SearchField, Summary } from './PharmacyControls';
import prescriptionArt from './pharmacy-prescription.svg';
import paidArt from './pharmacy-paid.svg';
import expiryArt from './inventory-expiry.svg';
import ui from './Pharmacy.module.css';
import styles from './PrescriptionDispensingPage.module.css';

type Prescription = {
  prescriptionId: number;
  medicalRecordId: number;
  active: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  paymentStatus: string | null;
  totalPrice: number | null;
  details: {
    prescriptionDetailId: number;
    medicineId: number;
    medicineName: string;
    quantity: number;
    dosage: string;
    frequency: string;
    duration: string;
    instruction: string | null;
  }[];
  dispensedAt?: string;
  patientName?: string;
  doctorName?: string;
};

type MedicalRecord = {
  medicalRecordId: number;
  patientId: number;
  patientName: string;
  doctorName: string;
  clinicalConclusion: string | null;
  initialDiagnosis: string | null;
};

type Patient = { dateOfBirth?: string; gender?: string };
type QueueFilter = 'all' | 'paid' | 'unpaid';

// Dispensed prescriptions leave the active queue. History is local to this browser.
const DISPENSE_HISTORY_KEY = 'pharmacist.dispenseHistory';
const DISPENSE_HISTORY_LIMIT = 50;

const readDispenseHistory = (): Prescription[] => {
  try {
    const raw = localStorage.getItem(DISPENSE_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveDispenseHistory = (entry: Prescription): Prescription[] => {
  const next = [entry, ...readDispenseHistory().filter(p => p.prescriptionId !== entry.prescriptionId)]
    .slice(0, DISPENSE_HISTORY_LIMIT);
  localStorage.setItem(DISPENSE_HISTORY_KEY, JSON.stringify(next));
  return next;
};

function prescriptionTime(item: Prescription, history: boolean) {
  const timestamp = history ? item.dispensedAt || item.updatedAt || item.createdAt : item.createdAt;
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  const day = toLocalDateString(date);
  const time = date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  return !history && day === toLocalDateString() ? time : time + ' · ' + formatDate(day);
}

function PatientInfo({ patientId }: { patientId?: number }) {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [asOf] = useState(() => Date.now());
  useEffect(() => {
    if (!patientId) return;
    let current = true;
    getPatientById(patientId)
      .then(res => { if (current) setPatient(res.data || res); })
      .catch(err => { console.error('Error fetching patient details:', err); });
    return () => { current = false; };
  }, [patientId]);

  if (!patient) return null;
  const gender = patient.gender === 'MALE' ? 'Nam' : patient.gender === 'FEMALE' ? 'Nữ' : 'Chưa xác định';
  const age = patient.dateOfBirth
    ? Math.abs(new Date(asOf - new Date(patient.dateOfBirth).getTime()).getUTCFullYear() - 1970)
    : null;
  return <small>{gender}{age !== null && ' · ' + age + ' tuổi'}</small>;
}

function PaymentStatus({ paid }: { paid: boolean }) {
  return paid
    ? <span className={styles.paid}><CircleCheck /> Đã thanh toán</span>
    : <span className={styles.unpaid}><Clock3 /> Chờ thanh toán</span>;
}

export default function PrescriptionDispensingPage() {
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [historyPrescriptions, setHistoryPrescriptions] = useState<Prescription[]>(readDispenseHistory);
  const [medicalRecords, setMedicalRecords] = useState<MedicalRecord[]>([]);
  const [lots, setLots] = useState<MedicineLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>();
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState(false);
  const [autoPrint, setAutoPrint] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const detailPanel = useRef<HTMLElement>(null);
  const loadSequence = useRef(0);

  const loadData = () => {
    const sequence = ++loadSequence.current;
    return Promise.all([getPrescriptions(), getMedicalRecords(), getMedicineLots()])
      .then(([prescRes, medRecRes, lotsRes]) => {
        if (sequence !== loadSequence.current) return;
        const all: Prescription[] = prescRes.data || prescRes || [];
        setPrescriptions(all.filter(item => item.active !== false));
        setMedicalRecords(medRecRes.data || medRecRes || []);
        setLots(lotsRes.data || lotsRes || []);
        setLoadError(false);
      })
      .catch(err => {
        if (sequence !== loadSequence.current) return;
        console.error(err);
        setLoadError(true);
      })
      .finally(() => {
        if (sequence === loadSequence.current) setLoading(false);
      });
  };

  useEffect(() => {
    loadData();
    const handleWsUpdate = (event: Event) => {
      const message = (event as CustomEvent).detail;
      if (message?.type === 'PRESCRIPTION_UPDATE' || message?.type === 'PRESCRIPTION') {
        toast.success('Có đơn thuốc mới vừa được bác sĩ kê (Real-time)!', { duration: 5000, position: 'top-right' });
        loadData();
      }
    };

    window.addEventListener('ws-update', handleWsUpdate);
    const interval = setInterval(loadData, 5000);
    return () => {
      window.removeEventListener('ws-update', handleWsUpdate);
      clearInterval(interval);
    };
  }, []);

  const records = new Map(medicalRecords.map(record => [record.medicalRecordId, record]));
  const today = toLocalDateString();
  const available = new Map<number, number>();
  for (const lot of lots) {
    if (!isActive(lot) || (lot.expiryDate && lot.expiryDate < today)) continue;
    available.set(lot.medicineId, (available.get(lot.medicineId) ?? 0) + lot.quantity);
  }
  const paidCount = prescriptions.filter(p => p.paymentStatus === 'PAID').length;
  const summary = [
    { key: 'all', label: 'Chờ cấp phát', value: prescriptions.length, tone: 'blue', unit: 'đơn',
      hint: 'Tất cả đơn đang chờ cấp phát', art: prescriptionArt },
    { key: 'paid', label: 'Đã thu tiền', value: paidCount, tone: 'mint', unit: 'đơn',
      hint: 'Đơn đã thanh toán và đang chờ cấp phát', art: paidArt },
    { key: 'unpaid', label: 'Chờ thu tiền', value: prescriptions.length - paidCount, tone: 'amber', unit: 'đơn',
      hint: 'Đơn chưa thanh toán', art: expiryArt },
  ] as const;

  const term = query.toLowerCase();
  const items = (history ? historyPrescriptions : prescriptions).filter(item => {
    if (!history && filter !== 'all' && (filter === 'paid') !== (item.paymentStatus === 'PAID')) return false;
    const record = records.get(item.medicalRecordId);
    return ['RX-' + item.prescriptionId, item.patientName || record?.patientName, item.doctorName || record?.doctorName]
      .some(field => field?.toLowerCase().includes(term));
  });
  const selected = selectedId === null ? undefined : items.find(item => item.prescriptionId === selectedId) ?? items[0];
  // Keep the displayed prescription selected when new orders arrive at the front of the queue.
  if (selected && selected.prescriptionId !== selectedId) setSelectedId(selected.prescriptionId);
  const record = selected && records.get(selected.medicalRecordId);
  const paid = selected?.paymentStatus === 'PAID';
  const details = (selected?.details || []).map(item => {
    const stock = available.get(item.medicineId) ?? 0;
    return { ...item, stock, shortage: item.quantity - stock };
  });
  const shortage = details.some(item => item.shortage > 0);

  function resetSelection() {
    setSelectedId(undefined);
    setErrorMsg(null);
  }

  function changeView(showHistory: boolean, nextFilter: QueueFilter) {
    setHistory(showHistory);
    setFilter(nextFilter);
    setQuery('');
    resetSelection();
  }

  async function handleCashPayment() {
    if (!selected || history || submitting || paid) return;
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await recordPrescriptionCashPayment(selected.prescriptionId);
      toast.success('Đã xác nhận thanh toán tiền mặt đơn thuốc thành công!');
      setSelectedId(selected.prescriptionId);
      if (filter === 'unpaid') setFilter('all');
      await loadData();
    } catch (err) {
      setErrorMsg(requestError(err) || 'Đã xảy ra lỗi khi ghi nhận thanh toán.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDispense() {
    if (!selected || history || submitting || !paid || shortage) return;
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const dispensed = await dispensePrescription(selected.prescriptionId);
      setHistoryPrescriptions(saveDispenseHistory({
        ...selected,
        ...(dispensed && typeof dispensed === 'object' ? dispensed : {}),
        active: false,
        dispensedAt: new Date().toISOString(),
        patientName: record?.patientName,
        doctorName: record?.doctorName,
      }));
      toast.success(`Đã cấp phát thành công đơn thuốc #${selected.prescriptionId} cho bệnh nhân!`);
      if (autoPrint) console.log('Auto-printing label for prescription:', selected.prescriptionId);
      setLoading(true);
      resetSelection();
      await loadData();
    } catch (err) {
      setErrorMsg(requestError(err) || 'Đã xảy ra lỗi khi cấp phát đơn thuốc.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={ui.inventory} aria-label="Cấp phát thuốc">
      <div className={`${ui.heading} ${styles.heading}`}>
        <h1>{history ? 'Lịch sử cấp phát' : 'Cấp phát thuốc'}</h1>
        <div className={ui.buttons}>
          <button className={ui.secondary} onClick={() => changeView(!history, 'all')} disabled={submitting}>
            {history ? <><ArrowLeft /> Danh sách chờ</> : <><History /> Lịch sử cấp phát</>}
          </button>
        </div>
      </div>
      {history ? (
        <p className={styles.caption}>Tối đa {DISPENSE_HISTORY_LIMIT} đơn gần nhất đã cấp phát trên trình duyệt này.</p>
      ) : (
        <Summary<QueueFilter> label="Lọc đơn chờ cấp phát" items={summary} selected={filter}
          onChange={key => changeView(false, key)} loading={loading || loadError} />
      )}

      {loadError && (
        <div className={styles.alert} role="alert">
          <CircleAlert /> Không thể tải dữ liệu từ server. Vui lòng kiểm tra kết nối.
          <button className={ui.secondary} onClick={() => loadData()}>Thử lại</button>
        </div>
      )}
      {loading ? (
        <div className={ui.empty} role="status"><RefreshCw className="animate-spin" /> Đang tải đơn thuốc...</div>
      ) : (
        <div className={styles.layout}>
          <section className={`${ui.panel} ${styles.queue}`} aria-label={history ? 'Đơn đã cấp phát' : 'Danh sách chờ'}>
            <div className={styles.queueHead}>
              <h2>{history ? 'Đã cấp phát' : 'Danh sách chờ'} <span>{items.length}</span></h2>
              <ReloadButton loading={loading} onClick={() => { setLoading(true); loadData(); }} />
            </div>
            <div className={styles.search}>
              <SearchField value={query} onChange={value => { setQuery(value); resetSelection(); }}
                placeholder="Tìm mã đơn, tên, bác sĩ..." label="Tìm mã đơn, bệnh nhân, bác sĩ" />
            </div>
            <div className={styles.list}>
              {items.length === 0 && (
                <div className={ui.empty} role="status">
                  {query || filter !== 'all' ? <>
                    Không tìm thấy đơn phù hợp.
                    <button className={ui.secondary} onClick={() => changeView(history, 'all')}>Xóa bộ lọc</button>
                  </> : history ? 'Chưa có lịch sử đơn thuốc nào được cấp phát.' : 'Không có đơn thuốc nào đang chờ cấp phát.'}
                </div>
              )}
              {items.map(item => {
                const related = records.get(item.medicalRecordId);
                const current = selected?.prescriptionId === item.prescriptionId;
                return (
                  <button type="button" key={item.prescriptionId} disabled={submitting} aria-pressed={current}
                    className={styles.ticket} onClick={() => {
                      setSelectedId(item.prescriptionId);
                      setErrorMsg(null);
                      detailPanel.current?.focus({ preventScroll: true });
                      detailPanel.current?.scrollIntoView({ block: 'nearest' });
                    }}>
                    <span className={styles.ticketHead}>
                      <b>RX-{item.prescriptionId}</b>
                      <span>{prescriptionTime(item, history)}</span>
                    </span>
                    <strong>{item.patientName || related?.patientName || 'Đang tải...'}</strong>
                    <span className={styles.doctor}><Stethoscope size={14} /> {item.doctorName || related?.doctorName || 'Đang tải...'}</span>
                    <span className={styles.ticketFoot}>
                      {history ? <b>{formatPrice(item.totalPrice || 0)}</b> : <PaymentStatus paid={item.paymentStatus === 'PAID'} />}
                      <span>{item.details?.length || 0} loại</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section ref={detailPanel} tabIndex={-1} className={`${ui.panel} ${styles.detail}`} aria-label="Chi tiết đơn thuốc">
            {selected ? <>
              <div className={styles.detailHead}>
                <h2><ClipboardList size={19} /> Đơn thuốc <span>RX-{selected.prescriptionId}</span></h2>
                {history ? <span className={styles.paid}><PackageCheck /> Đã cấp phát</span> : <PaymentStatus paid={paid} />}
              </div>
              <div className={styles.patient}>
                <div className={styles.person}>
                  <span className={styles.avatar}><UserRound size={23} /></span>
                  <div>
                    <h3>{selected.patientName || record?.patientName || 'Đang tải...'}</h3>
                    <PatientInfo key={record?.patientId} patientId={record?.patientId} />
                  </div>
                </div>
                <div className={styles.prescriber}>
                  <strong>{selected.doctorName || record?.doctorName || 'Đang tải...'}</strong>
                  <small>Bác sĩ chỉ định · Bệnh án #{selected.medicalRecordId}</small>
                </div>
              </div>
              <p className={styles.diagnosis}>
                <span>Chẩn đoán</span> {record?.clinicalConclusion || record?.initialDiagnosis || 'Chưa có chẩn đoán chi tiết'}
              </p>
              {history && (
                <p className={styles.completed}>
                  <CircleCheck size={16} /> Đã cấp phát lúc {prescriptionTime(selected, true)} · {paid ? 'Đã thanh toán' : 'Chờ thanh toán'}
                </p>
              )}
              {shortage && !history && (
                <div className={styles.alert} role="alert">
                  <CircleAlert /> <span><strong>Cảnh báo tồn kho khả dụng thấp</strong>
                    Một số thuốc có yêu cầu vượt quá tồn kho thực tế trong hệ thống. Vui lòng nhập thêm lô mới hoặc báo lại bác sĩ.
                  </span>
                </div>
              )}

              <table className={styles.medicines} aria-label="Thuốc trong đơn">
                <thead>
                  <tr>
                    <th>Tên thuốc / cách dùng</th>
                    <th>Yêu cầu</th>
                    {!history && <th>Tồn khả dụng</th>}
                    <th>Cấp phát thực</th>
                    {!history && <th>Trạng thái</th>}
                  </tr>
                </thead>
                <tbody>
                  {details.map(item => (
                    <tr key={item.prescriptionDetailId}>
                      <td className={styles.drug}>
                        <strong>{item.medicineName}</strong>
                        <small>{[item.dosage, item.frequency, item.duration].filter(Boolean).join(' · ')}</small>
                        {item.instruction && <small className={styles.instruction}>{item.instruction}</small>}
                      </td>
                      <td data-label="Yêu cầu">{item.quantity}</td>
                      {!history && <td data-label="Tồn khả dụng" className={item.shortage > 0 ? styles.missing : ''}>
                        {item.stock.toLocaleString('vi-VN')}
                      </td>}
                      <td data-label="Cấp phát thực"><b>{item.quantity}</b></td>
                      {!history && (
                        <td className={styles.availability}>
                          {item.shortage > 0 ? <span className={ui.expired}>Thiếu {item.shortage}</span>
                            : <span className={styles.enough}><Check size={14} /> Đủ hàng (FIFO)</span>}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className={styles.amount}>
                <span>Tổng tiền đơn thuốc</span>
                <strong>{formatPrice(selected.totalPrice || 0)}</strong>
              </div>

              {errorMsg && <div className={styles.alert} role="alert"><CircleAlert /> {errorMsg}</div>}
              {!history && !paid && (
                <div className={styles.payment}>
                  <div>
                    <h3><QrCode size={18} /> Chuyển khoản QR</h3>
                    <PaymentQr amount={Number(selected.totalPrice)} code={`PR-${selected.prescriptionId}`}
                      imageClassName="w-36 h-36 object-contain rounded-lg" />
                    <p>Nội dung bắt buộc <b>PR-{selected.prescriptionId}</b></p>
                  </div>
                  <div>
                    <h3><Banknote size={18} /> Tiền mặt tại quầy</h3>
                    <p>Chỉ xác nhận sau khi đã nhận đủ <b>{formatPrice(selected.totalPrice || 0)}</b>.</p>
                    <button type="button" className={ui.secondary} onClick={handleCashPayment} disabled={submitting || loadError}>
                      Xác nhận tiền mặt đơn thuốc
                    </button>
                  </div>
                </div>
              )}
              {!history && (
                <div className={styles.footer}>
                  <label>
                    <input type="checkbox" checked={autoPrint} onChange={e => setAutoPrint(e.target.checked)} />
                    Tự động in nhãn thuốc sau khi xác nhận
                  </label>
                  <div className={ui.buttons}>
                    <button className={ui.secondary} disabled={submitting}
                      onClick={() => { setSelectedId(null); setErrorMsg(null); }}>Hủy chọn</button>
                    <button type="button" className={ui.primary} onClick={handleDispense}
                      disabled={submitting || shortage || !paid || loadError}>
                      {submitting ? 'Đang xử lý...' : paid ? <><PackageCheck /> Xác nhận cấp phát</> : 'Chờ thanh toán'}
                    </button>
                  </div>
                </div>
              )}
            </> : (
              <div className={ui.empty}>
                <ClipboardList />
                {items.length ? 'Chọn một đơn thuốc để xem chi tiết.' : 'Chưa có đơn thuốc để hiển thị.'}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
