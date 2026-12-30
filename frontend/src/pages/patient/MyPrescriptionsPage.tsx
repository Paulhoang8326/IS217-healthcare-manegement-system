import { useEffect, useId, useState } from 'react';
import { ChevronDown, CircleCheck, ClipboardPlus, Clock3, Pill, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { getMedicalRecords } from '../../services/medicalRecordService';
import { getPrescriptions } from '../../services/prescriptionService';

interface MedicalRecord {
  medicalRecordId: number;
  doctorName: string | null;
  initialDiagnosis: string | null;
  appointmentDate: string | null;
}

interface Prescription {
  prescriptionId: number;
  active: boolean;
  note: string | null;
  paymentStatus?: 'UNPAID' | 'PARTIAL' | 'PAID' | null;
  historyId?: number;
  dispensedAt?: string | null;
  medicalRecordId: number;
  createdAt: string | null;
  details: {
    prescriptionDetailId: number;
    medicineName: string;
    dosage: string;
    frequency: string;
    duration: string;
    instruction: string | null;
    quantity: number;
  }[];
}

type PatientPrescription = Prescription & { record?: MedicalRecord };

function formatDate(date?: string | null) {
  return date ? date.slice(0, 10).split('-').reverse().join('/') : 'N/A';
}

export default function MyPrescriptionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const recordIdParam = searchParams.get('recordId');

  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'recordsError'>('loading');
  const [prescriptions, setPrescriptions] = useState<PatientPrescription[]>([]);

  useEffect(() => {
    if (status !== 'loading') return;
    let cancelled = false;

    async function load() {
      const [orders, visits] = await Promise.allSettled([getPrescriptions(), getMedicalRecords()]);
      if (cancelled) return;

      if (
        orders.status === 'rejected' || !Array.isArray(orders.value) ||
        orders.value.some(order => !Array.isArray(order?.details) || typeof order.active !== 'boolean')
      ) {
        setStatus('error');
        return;
      }

      const records: MedicalRecord[] | null = visits.status === 'fulfilled' && Array.isArray(visits.value)
        ? visits.value : null;
      const byId = new Map(records?.map(record => [record.medicalRecordId, record]));
      const list: Prescription[] = orders.value;
      setPrescriptions(list
        .filter(order => order.active || order.dispensedAt ||
          (order.historyId != null && order.paymentStatus === 'PAID'))
        .map(order => ({ ...order, record: byId.get(order.medicalRecordId) })));
      setStatus(records ? 'ready' : 'recordsError');
    }

    void load();
    return () => { cancelled = true; };
  }, [status]);

  const visible = recordIdParam
    ? prescriptions.filter(p => String(p.medicalRecordId) === recordIdParam)
    : prescriptions;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-20 text-slate-800">
      {recordIdParam && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold break-all">Hồ sơ y tế #{recordIdParam}</span>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="flex min-h-11 items-center gap-1 rounded-xl px-3 font-semibold text-primary hover:bg-blue-50"
          >
            <X size={16} aria-hidden="true" /> Bỏ lọc
          </button>
        </div>
      )}

      {(status === 'error' || status === 'recordsError') && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          <span>{status === 'error' ? 'Không thể tải danh sách đơn thuốc.' : 'Không thể tải thông tin hồ sơ y tế.'}</span>
          <button type="button" onClick={() => setStatus('loading')} className="shrink-0 font-bold underline">Thử lại</button>
        </div>
      )}

      {status === 'loading' && (
        <div role="status" className="flex justify-center p-12">
          <span className="sr-only">Đang tải đơn thuốc</span>
          <span className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      )}

      {(status === 'ready' || status === 'recordsError') && (
        visible.length > 0 ? (
          <PrescriptionList key={recordIdParam} prescriptions={visible} />
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-10 text-center text-sm text-slate-600">
            {recordIdParam
              ? `Hồ sơ y tế ${recordIdParam} chưa có đơn thuốc để hiển thị.`
              : 'Chưa có đơn thuốc để hiển thị.'}
          </p>
        )
      )}
    </div>
  );
}

const filterLabels = {
  pending: 'Chờ cấp phát',
  history: 'Lịch sử',
};

function PrescriptionList({ prescriptions }: { prescriptions: PatientPrescription[] }) {
  const orders = {
    pending: prescriptions.filter(p => p.active),
    history: prescriptions.filter(p => !p.active),
  };
  const [filter, setFilter] = useState<keyof typeof filterLabels>(orders.pending.length ? 'pending' : 'history');
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div
        role="group"
        aria-label="Lọc đơn thuốc theo trạng thái"
        className="grid grid-cols-2 gap-1.5 sm:flex sm:gap-7 sm:border-b sm:border-slate-200"
      >
        {(['pending', 'history'] as const).map(status => {
          const selected = filter === status;
          return (
            <button
              type="button"
              key={status}
              aria-pressed={selected}
              onClick={() => {
                if (!selected) {
                  setFilter(status);
                  setExpanded(null);
                }
              }}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-1 py-1 text-xs sm:-mb-px sm:gap-2 sm:rounded-none sm:border-x-0 sm:border-t-0 sm:border-b-[3px] sm:bg-transparent sm:pt-0 sm:pb-3 sm:text-sm ${
                selected
                  ? 'border-primary bg-blue-50 font-bold text-primary'
                  : 'border-slate-200 bg-white font-medium text-slate-600 hover:text-primary sm:border-transparent'
              }`}
            >
              {filterLabels[status]}
              <span className={`rounded-lg px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${selected ? 'bg-primary text-white' : 'bg-slate-100'}`}>
                {orders[status].length}
              </span>
            </button>
          );
        })}
      </div>

      <section aria-label={filterLabels[filter]} className="space-y-3">
        {orders[filter].length === 0 && (
          <p className="rounded-2xl border border-slate-200 bg-white px-5 py-6 text-center text-sm text-slate-600">
            {filter === 'pending' ? 'Hiện không có đơn thuốc chờ cấp phát.' : 'Chưa có đơn thuốc trong lịch sử.'}
          </p>
        )}
        {orders[filter].map(pres => {
          const id = pres.active ? `pending-${pres.prescriptionId}` : `history-${pres.historyId}`;
          return (
            <PrescriptionRow
              key={id}
              pres={pres}
              open={expanded === id}
              onToggle={() => setExpanded(expanded === id ? null : id)}
            />
          );
        })}
      </section>
    </div>
  );
}

function PrescriptionRow({ pres, open, onToggle }: {
  pres: PatientPrescription;
  open: boolean;
  onToggle: () => void;
}) {
  const panelId = useId();
  const issued = formatDate(pres.createdAt || pres.record?.appointmentDate);
  const filled = pres.dispensedAt;
  const hasStatus = pres.active || Boolean(filled);
  const StatusIcon = pres.active ? Clock3 : CircleCheck;

  return (
    <article className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${open ? 'border-blue-400' : 'border-slate-200'}`}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className={`grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-2 p-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-offset-[-3px] lg:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] lg:gap-x-4 lg:px-5 lg:py-4 ${open ? 'bg-blue-50/30' : ''}`}
        >
          <span className="hidden rounded-xl bg-blue-50 p-2.5 text-primary lg:block">
            <ClipboardPlus size={19} aria-hidden="true" />
          </span>
          <span className="min-w-0 max-lg:col-span-2">
            <span className={`block text-[15px] font-bold ${open ? 'text-primary' : 'text-slate-900'}`}>
              Đơn thuốc #{pres.prescriptionId}
            </span>
            <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs font-normal text-slate-600 lg:text-[13px]">
              <span className="tabular-nums">
                {filled ? `Cấp lúc ${filled.slice(11, 16)} · ${formatDate(filled)}` : `Ngày kê: ${issued}`}
              </span>
              {pres.record?.doctorName && (
                <span className="break-words"><span aria-hidden="true" className="mr-2 hidden text-slate-400 lg:inline">·</span>BS. {pres.record.doctorName}</span>
              )}
            </span>
          </span>
          <span className={`text-xs font-medium text-slate-600 lg:justify-self-end lg:text-[13px] ${
            hasStatus ? 'justify-self-end max-lg:order-last max-lg:col-span-2 lg:mr-4' : 'col-span-3 lg:col-span-2'
          }`}>
            {pres.details.length} loại thuốc
          </span>
          {hasStatus && (
            <span className={`flex items-center gap-1.5 justify-self-start rounded-full px-2 py-1 text-xs font-semibold lg:px-2.5 ${
              pres.active ? 'bg-amber-100/70 text-amber-800' : 'bg-emerald-100/70 text-emerald-800'
            }`}>
              <StatusIcon size={14} aria-hidden="true" className="hidden lg:block" />
              {pres.active ? filterLabels.pending : 'Đã cấp phát'}
            </span>
          )}
          <ChevronDown size={18} aria-hidden="true" className={`justify-self-end motion-safe:transition-transform max-lg:col-start-3 max-lg:row-start-1 ${open ? 'rotate-180 text-primary' : 'text-slate-500'}`} />
        </button>
      </h3>
      <div
        id={panelId}
        aria-hidden={!open}
        className={`grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ${open ? 'grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="mx-3 border-t border-slate-200 pt-4 pb-1 sm:mx-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <h4 className="font-bold">Danh sách thuốc</h4>
              {filled && <span className="text-xs text-slate-600">Ngày kê: {issued}</span>}
            </div>
            {pres.record?.initialDiagnosis && (
              <p className="mt-1 break-words text-xs text-slate-600">Chẩn đoán: {pres.record.initialDiagnosis}</p>
            )}
            <ul className="mt-1 divide-y divide-dashed divide-slate-200">
              {pres.details.map(med => (
                <li key={med.prescriptionDetailId} className="flex items-start gap-3 py-3.5">
                  <span className="hidden rounded-lg bg-blue-50 p-2 text-primary sm:block">
                    <Pill size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1 break-words">
                    <p className="text-sm font-semibold text-slate-900">{med.medicineName}</p>
                    <p className="text-[13px] text-slate-600">
                      {[med.dosage, med.frequency, med.duration].filter(Boolean).join(' · ')}
                    </p>
                    {med.instruction && <p className="text-[13px] text-slate-600">Hướng dẫn: {med.instruction}</p>}
                  </div>
                  <span className="shrink-0 text-xs font-semibold tabular-nums sm:text-[13px]">Số lượng: {med.quantity}</span>
                </li>
              ))}
            </ul>
            {pres.note && (
              <p className="mb-3 break-words rounded-xl bg-slate-50 p-3 text-[13px] text-slate-700">
                <strong>Lời dặn của bác sĩ: </strong>{pres.note}
              </p>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
