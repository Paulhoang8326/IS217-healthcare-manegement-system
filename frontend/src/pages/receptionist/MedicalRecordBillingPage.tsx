import React, { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';
import { getMedicalRecords } from '../../services/medicalRecordService';
import { recordMedicalRecordCashPayment } from '../../services/paymentService';
import { showConfirm } from '../../components/common/ConfirmModal';

const formatLocalISO = (date: Date) => {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
};

const MedicalRecordBillingPage: React.FC = () => {
    const [draftRecords, setDraftRecords] = useState<any[]>([]);
    const [loadingDrafts, setLoadingDrafts] = useState(true);
    const [selectedRecord, setSelectedRecord] = useState<any>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedDate, setSelectedDate] = useState(() => formatLocalISO(new Date()));

    // Payment form
    const [paymentNote, setPaymentNote] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const fetchDraftRecords = async () => {
        try {
            setLoadingDrafts(true);
            const res = await getMedicalRecords({ status: 'DRAFT', date: selectedDate });
            setDraftRecords(Array.isArray(res) ? res : res.content || []);
        } catch (err) {
            console.error("Lỗi tải bệnh án chờ thanh toán:", err);
            toast.error("Không thể tải danh sách bệnh án chờ thanh toán");
        } finally {
            setLoadingDrafts(false);
        }
    };

    useEffect(() => {
        fetchDraftRecords();
    }, [selectedDate]);

    const filteredDrafts = draftRecords.filter(rec =>
        rec.patientName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        String(rec.medicalRecordId).includes(searchTerm)
    );

    const handleSelectRecord = (rec: any) => {
        setSelectedRecord(rec);
        setPaymentNote('');
    };

    const handleProcessPayment = async () => {
        if (!selectedRecord) return;

        const totalPrice = selectedRecord.totalPrice || 0;
        if (totalPrice <= 0) {
            toast.error("Bệnh án chưa có chỉ định dịch vụ hoặc tổng phí bằng 0");
            return;
        }

        const confirmed = await showConfirm(
            `Xác nhận thu ${totalPrice.toLocaleString('vi-VN')} VNĐ cho bệnh án ${selectedRecord.medicalRecordId} - Bệnh nhân ${selectedRecord.patientName}?`,
            {
                title: 'Xác nhận thu phí bệnh án',
                confirmText: 'Thu tiền',
                cancelText: 'Hủy',
                type: 'info',
            }
        );
        if (!confirmed) return;

        setSubmitting(true);
        try {
            await recordMedicalRecordCashPayment(selectedRecord.medicalRecordId, {
                receivedAmount: totalPrice,
                receiptNumber: `MR-${selectedRecord.medicalRecordId}`,
                note: paymentNote || undefined,
            });
            toast.success("Thu phí bệnh án thành công! Hồ sơ đã được kích hoạt cho kỹ thuật viên.");
            setSelectedRecord(null);
            fetchDraftRecords();
        } catch (err: any) {
            console.error("Lỗi ghi nhận thanh toán:", err);
            toast.error(err.response?.data?.message || "Lỗi ghi nhận thanh toán bệnh án");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="p-6 max-w-7xl mx-auto animate-fade-in">
            {/* Page Header */}
            <div className="mb-8">
                <h1 className="text-2xl font-black text-slate-800 tracking-tight">Thu Phí Bệnh Án</h1>
                <p className="text-slate-500 font-medium">Thu tiền mặt các hồ sơ bệnh án walk-in có chỉ định cận lâm sàng, kích hoạt hồ sơ cho kỹ thuật viên xử lý</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left: Draft Records List */}
                <div className="lg:col-span-1 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm h-fit">
                    <h3 className="text-base font-black text-slate-800 mb-4 flex items-center gap-2">
                        <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                        Bệnh án chờ thu phí ({filteredDrafts.length})
                    </h3>

                    {/* Date filter */}
                    <div className="space-y-3.5 mb-4">
                        <div>
                            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Lọc theo ngày khám</label>
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => {
                                    setLoadingDrafts(true);
                                    setSelectedDate(e.target.value);
                                    setSelectedRecord(null);
                                }}
                                className="w-full px-4 py-2.5 rounded-2xl border border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none text-sm font-bold text-slate-800 transition-all bg-slate-50/50"
                            />
                        </div>

                        <div>
                            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Tìm bệnh nhân / mã BA</label>
                            <div className="relative">
                                <input
                                    type="text"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    placeholder="Tìm tên bệnh nhân hoặc mã BA..."
                                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none text-sm font-semibold text-slate-800 transition-all bg-slate-50/50"
                                />
                                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                    </svg>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Records list */}
                    {loadingDrafts ? (
                        <div className="py-10 text-center text-slate-400 font-medium animate-pulse">Đang tải bệnh án...</div>
                    ) : (
                        <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                            {filteredDrafts.map((rec) => {
                                const isSelected = selectedRecord?.medicalRecordId === rec.medicalRecordId;
                                return (
                                    <button
                                        key={rec.medicalRecordId}
                                        onClick={() => handleSelectRecord(rec)}
                                        className={`w-full text-left p-4 rounded-2xl border transition-all flex flex-col gap-1.5 ${
                                            isSelected
                                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-600/10'
                                            : 'bg-slate-50/50 border-slate-200/60 hover:bg-slate-100/50 text-slate-700'
                                        }`}
                                    >
                                        <div className="flex justify-between items-center w-full">
                                            <span className="font-bold text-sm tracking-tight">{rec.patientName}</span>
                                            <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                                                isSelected ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                                            }`}>
                                                Chờ thu phí
                                            </span>
                                        </div>
                                        <div className={`text-xs ${isSelected ? 'text-white/80' : 'text-slate-400'} font-medium`}>
                                            Mã BA: {rec.medicalRecordId} • BS: {rec.doctorName}
                                        </div>
                                        <div className={`text-xs font-black mt-1 ${isSelected ? 'text-white' : 'text-indigo-600'}`}>
                                            Tổng phí: {(rec.totalPrice || 0).toLocaleString('vi-VN')} VNĐ
                                        </div>
                                    </button>
                                );
                            })}

                            {filteredDrafts.length === 0 && (
                                <p className="text-center text-slate-400 italic py-10 text-sm">Không có bệnh án chờ thu phí trong ngày này</p>
                            )}
                        </div>
                    )}
                </div>

                {/* Right: Billing Detail & Payment */}
                <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
                    {selectedRecord ? (
                        <div className="space-y-6">
                            {/* Patient Info Header */}
                            <div className="border-b border-slate-100 pb-5">
                                <div className="flex justify-between items-start">
                                    <div>
                                        <span className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">Hồ sơ bệnh án chờ thanh toán</span>
                                        <h3 className="text-lg font-black text-slate-800 mt-1">
                                            Bệnh nhân: <span className="text-indigo-600">{selectedRecord.patientName}</span>
                                        </h3>
                                        <p className="text-slate-400 text-xs font-semibold mt-1">
                                            MÃ BỆNH ÁN: {selectedRecord.medicalRecordId} | BÁC SĨ: {selectedRecord.doctorName}
                                        </p>
                                    </div>
                                    <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-100">
                                        DRAFT — CHỜ THANH TOÁN
                                    </span>
                                </div>
                            </div>

                            {/* Billing Summary Card */}
                            <div className="bg-gradient-to-br from-indigo-50 to-slate-50 rounded-2xl p-6 border border-indigo-100/50">
                                <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4">Thông tin thanh toán</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-3">
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">Mã bệnh án</span>
                                            <span className="text-sm font-black text-slate-800">{selectedRecord.medicalRecordId}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">Số biên lai</span>
                                            <span className="text-sm font-black text-indigo-600">MR-{selectedRecord.medicalRecordId}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">Bệnh nhân</span>
                                            <span className="text-sm font-bold text-slate-800">{selectedRecord.patientName}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">Bác sĩ chỉ định</span>
                                            <span className="text-sm font-bold text-slate-800">{selectedRecord.doctorName}</span>
                                        </div>
                                    </div>
                                    <div className="space-y-3">
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">Ngày khám</span>
                                            <span className="text-sm font-bold text-slate-800">
                                                {selectedRecord.appointmentDate
                                                    ? new Date(selectedRecord.appointmentDate).toLocaleDateString('vi-VN')
                                                    : selectedRecord.createdAt
                                                    ? new Date(selectedRecord.createdAt).toLocaleDateString('vi-VN')
                                                    : '—'}
                                            </span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">Chẩn đoán sơ bộ</span>
                                            <span className="text-sm font-bold text-slate-800 truncate max-w-[200px]">
                                                {selectedRecord.initialDiagnosis || 'Chưa cập nhật'}
                                            </span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-slate-500">Trạng thái hồ sơ</span>
                                            <span className="text-sm font-black text-amber-600">DRAFT</span>
                                        </div>
                                    </div>
                                </div>
                                {/* Total Amount */}
                                <div className="mt-6 pt-4 border-t border-indigo-100/50 flex justify-between items-end">
                                    <span className="text-sm font-black text-slate-500 uppercase tracking-wider">Tổng tiền cần thu</span>
                                    <span className="text-3xl font-black text-indigo-600">
                                        {(selectedRecord.totalPrice || 0).toLocaleString('vi-VN')} <span className="text-base">VNĐ</span>
                                    </span>
                                </div>
                            </div>

                            {/* Payment Note & Actions */}
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Ghi chú giao dịch (tùy chọn)</label>
                                    <input
                                        type="text"
                                        value={paymentNote}
                                        onChange={(e) => setPaymentNote(e.target.value)}
                                        className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none text-sm font-semibold text-slate-800 transition-all"
                                        placeholder="Nhập ghi chú nếu cần..."
                                    />
                                </div>

                                <div className="flex justify-end gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setSelectedRecord(null)}
                                        className="px-6 py-3 border border-slate-200 hover:border-slate-300 rounded-2xl text-slate-500 hover:text-slate-700 font-bold active:scale-95 transition-all text-sm"
                                    >
                                        Hủy bỏ
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleProcessPayment}
                                        disabled={submitting}
                                        className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-bold shadow-lg shadow-indigo-600/15 hover:shadow-xl hover:shadow-indigo-600/25 active:scale-95 transition-all text-sm flex items-center gap-2.5 disabled:opacity-50 disabled:pointer-events-none"
                                    >
                                        {submitting ? (
                                            <>
                                                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                                <span>Đang xử lý...</span>
                                            </>
                                        ) : (
                                            <>
                                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                                                </svg>
                                                <span>Xác nhận thu {(selectedRecord.totalPrice || 0).toLocaleString('vi-VN')} VNĐ</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-20 text-slate-300">
                            <div className="w-16 h-16 rounded-full bg-slate-50 flex items-center justify-center mb-4">
                                <svg className="w-7 h-7 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                                </svg>
                            </div>
                            <h4 className="font-black text-slate-400 text-sm uppercase tracking-wider">Thu phí bệnh án</h4>
                            <p className="text-slate-400 text-xs mt-2 text-center max-w-sm font-semibold">
                                Chọn một hồ sơ bệnh án chờ thanh toán ở cột bên trái để xem thông tin chi tiết và xử lý thu phí tiền mặt.
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MedicalRecordBillingPage;
