import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { getPaymentRecords, recordMedicalRecordCashPayment } from '../../services/paymentService';
import { recordPrescriptionCashPayment } from '../../services/prescriptionService';
import { showConfirm } from '../../components/common/ConfirmModal';

type StatusFilter = 'UNPAID' | 'PAID' | 'ALL';
type TypeFilter = 'ALL' | 'APPOINTMENT' | 'MEDICAL_RECORD' | 'PRESCRIPTION';

const formatMoney = (value: any) =>
  `${(Number(value) || 0).toLocaleString('vi-VN')} đ`;

const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString('vi-VN') : '—';

const recordType = (record: any): Exclude<TypeFilter, 'ALL'> => {
  if (record.prescriptionId) return 'PRESCRIPTION';
  if (record.medicalRecordId) return 'MEDICAL_RECORD';
  return 'APPOINTMENT';
};

const TYPE_LABELS: Record<Exclude<TypeFilter, 'ALL'>, string> = {
  APPOINTMENT: 'Phí khám (lịch hẹn)',
  MEDICAL_RECORD: 'Viện phí hồ sơ',
  PRESCRIPTION: 'Đơn thuốc',
};

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  CANCELLED: { label: 'Lịch đã hủy', className: 'bg-slate-50 text-slate-600 border-slate-200' },
  PAYMENT_EXPIRED: { label: 'Lịch hết hạn', className: 'bg-slate-50 text-slate-600 border-slate-200' },
  UNPAID: { label: 'Chờ thanh toán', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  PARTIAL: { label: 'Thanh toán một phần', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  PAID: { label: 'Đã thanh toán', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

const voidBooking = (record: any) => record.paymentStatus === 'UNPAID' &&
  ['CANCELLED', 'PAYMENT_EXPIRED'].includes(record.appointmentStatus);

const billingStatus = (record: any) => STATUS_LABELS[voidBooking(record) ? record.appointmentStatus : record.paymentStatus];

const linkedId = (record: any) => {
  if (record.prescriptionId) return `Đơn thuốc #${record.prescriptionId}`;
  if (record.medicalRecordId) return `Hồ sơ #${record.medicalRecordId}`;
  if (record.appointmentId) return record.appointmentCode || `Lịch hẹn #${record.appointmentId}`;
  return '—';
};

const HospitalFeeCollectionPage: React.FC = () => {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('UNPAID');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRecords = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const params = statusFilter === 'ALL' ? { includeAppointmentStatus: true } : { paymentStatus: statusFilter };
      const data = await getPaymentRecords(params);
      setRecords(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'Không thể tải danh sách hóa đơn.');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
    setSelectedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return records.filter((record) => {
      if (typeFilter !== 'ALL' && recordType(record) !== typeFilter) return false;
      if (!keyword) return true;
      return [record.requestCode, record.appointmentCode, linkedId(record), String(record.paymentRecordId)]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(keyword));
    });
  }, [records, typeFilter, search]);

  const selected = records.find((record) => record.paymentRecordId === selectedId) ?? null;

  const totals = useMemo(() => ({
    count: filtered.length,
    amount: filtered.reduce((sum, record) => sum + (voidBooking(record) ? 0 : Number(record.totalPrice) || 0), 0),
  }), [filtered]);

  const canCollectCash = (record: any) =>
    record.paymentStatus !== 'PAID' && recordType(record) !== 'APPOINTMENT';

  const handleCollectCash = async () => {
    if (!selected) return;
    const amount = Number(selected.totalPrice) || 0;
    if (amount <= 0) {
      toast.error('Hóa đơn có tổng tiền bằng 0, không thể thu.');
      return;
    }

    const confirmed = await showConfirm(
      `Xác nhận thu tiền mặt ${formatMoney(amount)} cho ${linkedId(selected)} (${selected.requestCode})?`,
      { title: 'Xác nhận thu viện phí', confirmText: 'Thu tiền', cancelText: 'Hủy', type: 'info' },
    );
    if (!confirmed) return;

    setSubmitting(true);
    try {
      if (recordType(selected) === 'MEDICAL_RECORD') {
        await recordMedicalRecordCashPayment(selected.medicalRecordId, {
          receivedAmount: amount,
          receiptNumber: selected.requestCode,
          note: note.trim() || undefined,
        });
      } else {
        await recordPrescriptionCashPayment(selected.prescriptionId);
      }
      toast.success('Đã ghi nhận thanh toán tiền mặt.');
      setNote('');
      await loadRecords();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Không thể ghi nhận thanh toán.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full animate-fade-in pb-12">
      <div className="mb-6 flex flex-col lg:flex-row justify-between lg:items-end gap-4">
        <div>
          <h1 className="font-display text-[2rem] font-bold text-on-surface tracking-tight leading-tight">Thu viện phí</h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">
            {totals.count} hóa đơn · tổng {formatMoney(totals.amount)}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã thanh toán, mã lịch hẹn..."
            className="bg-surface-container-lowest border border-outline-variant/30 rounded-xl py-3 px-4 font-body text-sm font-medium text-on-surface focus:outline-none focus:border-primary shadow-sm min-w-[260px]"
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            className="bg-surface-container-lowest border border-outline-variant/30 rounded-xl px-4 py-3 font-body text-sm font-bold text-on-surface focus:outline-none focus:border-primary shadow-sm"
          >
            <option value="ALL">Tất cả loại hóa đơn</option>
            <option value="APPOINTMENT">{TYPE_LABELS.APPOINTMENT}</option>
            <option value="MEDICAL_RECORD">{TYPE_LABELS.MEDICAL_RECORD}</option>
            <option value="PRESCRIPTION">{TYPE_LABELS.PRESCRIPTION}</option>
          </select>
          <div className="flex bg-surface-container-low p-1 rounded-xl">
            {(['UNPAID', 'PAID', 'ALL'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-4 py-2 text-xs font-bold font-body rounded-lg transition-all ${statusFilter === status ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface'}`}
              >
                {status === 'UNPAID' ? 'Chờ thu' : status === 'PAID' ? 'Đã thu' : 'Tất cả'}
              </button>
            ))}
          </div>
          <button
            onClick={loadRecords}
            disabled={loading}
            className="px-4 py-3 rounded-xl border border-outline-variant/30 bg-surface-container-lowest text-sm font-bold text-on-surface hover:border-primary disabled:opacity-50"
          >
            Tải lại
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{errorMsg}</div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 flex-1 min-h-0">
        <div className="xl:col-span-2 bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low overflow-hidden flex flex-col">
          <div className="overflow-auto flex-1">
            <table className="w-full text-left min-w-[760px]">
              <thead className="bg-surface-container-low/50 sticky top-0 z-10">
                <tr>
                  {['Mã thanh toán', 'Loại', 'Liên kết', 'Tạo lúc', 'Tổng tiền', 'Trạng thái'].map((header, index) => (
                    <th
                      key={header}
                      className={`py-4 px-5 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low ${index === 4 ? 'text-right' : ''} ${index === 5 ? 'text-center' : ''}`}
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low font-body text-sm">
                {loading ? (
                  <tr><td colSpan={6} className="py-12 text-center text-on-surface-variant">Đang tải hóa đơn...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={6} className="py-12 text-center text-on-surface-variant">Không có hóa đơn nào phù hợp.</td></tr>
                ) : (
                  filtered.map((record) => {
                    const status = billingStatus(record) ?? { label: record.paymentStatus, className: 'bg-slate-50 text-slate-600 border-slate-200' };
                    const isSelected = record.paymentRecordId === selectedId;
                    return (
                      <tr
                        key={record.paymentRecordId}
                        onClick={() => { setSelectedId(record.paymentRecordId); setNote(''); }}
                        className={`cursor-pointer transition-colors ${isSelected ? 'bg-primary/5' : 'hover:bg-surface-container-low/30'}`}
                      >
                        <td className="py-4 px-5 font-bold text-primary">{record.requestCode || `#${record.paymentRecordId}`}</td>
                        <td className="py-4 px-5 text-on-surface">{TYPE_LABELS[recordType(record)]}</td>
                        <td className="py-4 px-5 text-on-surface-variant">{linkedId(record)}</td>
                        <td className="py-4 px-5 text-on-surface-variant">{formatDateTime(record.createdAt)}</td>
                        <td className="py-4 px-5 text-right font-bold text-on-surface">{formatMoney(record.totalPrice)}</td>
                        <td className="py-4 px-5 text-center">
                          <span className={`inline-block rounded-full border px-3 py-1 text-[11px] font-bold ${status.className}`}>{status.label}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low p-6 flex flex-col gap-5">
          {!selected ? (
            <p className="text-sm text-on-surface-variant text-center my-auto">Chọn một hóa đơn để xem chi tiết và thu tiền.</p>
          ) : (
            <>
              <div>
                <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">{TYPE_LABELS[recordType(selected)]}</p>
                <h2 className="font-display text-xl font-bold text-on-surface mt-1">{selected.requestCode || `#${selected.paymentRecordId}`}</h2>
                <p className="text-sm text-on-surface-variant mt-1">{linkedId(selected)}</p>
              </div>

              <dl className="grid grid-cols-2 gap-y-3 text-sm">
                <dt className="text-on-surface-variant">Tổng tiền</dt>
                <dd className="text-right font-bold text-on-surface">{formatMoney(selected.totalPrice)}</dd>
                <dt className="text-on-surface-variant">Đã nhận</dt>
                <dd className="text-right font-bold text-emerald-600">{formatMoney(selected.receivedAmount)}</dd>
                <dt className="text-on-surface-variant">Trạng thái</dt>
                <dd className="text-right font-bold text-on-surface">{billingStatus(selected)?.label ?? selected.paymentStatus}</dd>
                <dt className="text-on-surface-variant">Tạo lúc</dt>
                <dd className="text-right text-on-surface">{formatDateTime(selected.createdAt)}</dd>
                <dt className="text-on-surface-variant">Thanh toán lúc</dt>
                <dd className="text-right text-on-surface">{formatDateTime(selected.paidAt)}</dd>
              </dl>

              <div>
                <h3 className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-2">Giao dịch</h3>
                {(selected.transactions ?? []).length === 0 ? (
                  <p className="text-sm text-on-surface-variant">Chưa có giao dịch.</p>
                ) : (
                  <ul className="space-y-2">
                    {selected.transactions.map((tx: any) => (
                      <li key={tx.transactionId} className="rounded-xl border border-surface-container-low px-3 py-2 text-sm">
                        <div className="flex justify-between font-bold text-on-surface">
                          <span>{tx.gateway || tx.transferType || 'Giao dịch'}</span>
                          <span>{formatMoney(tx.transferAmount)}</span>
                        </div>
                        <div className="text-xs text-on-surface-variant mt-0.5">
                          {formatDateTime(tx.transactionDate)}
                          {tx.confirmedByEmail ? ` · ${tx.confirmedByEmail}` : ''}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {canCollectCash(selected) ? (
                <div className="mt-auto space-y-3">
                  {recordType(selected) === 'MEDICAL_RECORD' && (
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={500}
                      rows={2}
                      placeholder="Ghi chú (không bắt buộc)"
                      className="w-full rounded-xl border border-outline-variant/30 bg-surface-container-lowest px-3 py-2 text-sm focus:outline-none focus:border-primary"
                    />
                  )}
                  <button
                    onClick={handleCollectCash}
                    disabled={submitting}
                    className="w-full rounded-xl bg-primary py-3 text-sm font-bold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? 'Đang ghi nhận...' : `Thu tiền mặt ${formatMoney(selected.totalPrice)}`}
                  </button>
                </div>
              ) : voidBooking(selected) ? (
                <p className="mt-auto text-xs text-on-surface-variant">Lịch không còn hiệu lực. Không thu khoản này.</p>
              ) : selected.paymentStatus !== 'PAID' ? (
                <p className="mt-auto text-xs text-on-surface-variant">Phí khám theo lịch hẹn được thu tại quầy lễ tân hoặc qua chuyển khoản.</p>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default HospitalFeeCollectionPage;
