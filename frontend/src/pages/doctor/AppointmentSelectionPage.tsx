import React, { useEffect, useState } from 'react';
import { getAppointments, startAppointment } from '../../services/appointmentService';
import { getDoctorMe } from '../../services/doctorService';
import { createMedicalRecordFromAppointment, getMedicalRecords } from '../../services/medicalRecordService';
import { getMedicalServices, createMedicalServiceRequest } from '../../services/medicalServiceService';
import { getLabTests, createLabTestRequest } from '../../services/labService';
import { toast } from 'react-hot-toast';

const AppointmentSelectionPage: React.FC = () => {
    const [appointments, setAppointments] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [doctorInfo, setDoctorInfo] = useState<any>(null);
    
    // Selection state
    const [selectedAppt, setSelectedAppt] = useState<any>(null);

    // EMR creation state
    const [initialDiagnosis, setInitialDiagnosis] = useState('');
    const [clinicalNotes, setClinicalNotes] = useState('');
    const [treatmentPlan, setTreatmentPlan] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Active tab in clinical workspace
    const [activeTab, setActiveTab] = useState<'clinical' | 'services' | 'labs' | 'summary'>('clinical');

    // Lists of options
    const [availableServices, setAvailableServices] = useState<any[]>([]);
    const [availableLabTests, setAvailableLabTests] = useState<any[]>([]);

    // Selected items for prescription
    const [selectedServices, setSelectedServices] = useState<any[]>([]);
    const [selectedLabTests, setSelectedLabTests] = useState<any[]>([]);

    // Dropdown temp values
    const [currentServiceId, setCurrentServiceId] = useState('');
    const [currentLabTestId, setCurrentLabTestId] = useState('');

    const fetchQueueData = async () => {
        try {
            const docRes = await getDoctorMe();
            setDoctorInfo(docRes);
            
            const [checkedIn, inProgress, records] = await Promise.all([
                getAppointments({ doctorId: docRes.doctorId, status: 'CHECKED_IN' }),
                getAppointments({ doctorId: docRes.doctorId, status: 'IN_PROGRESS' }),
                getMedicalRecords({ doctorId: docRes.doctorId }),
            ]);
            const recordedAppointments = new Set((records.content || records).map((record: any) => record.appointmentId));
            const resumable = (inProgress.content || inProgress).filter((appointment: any) =>
                !recordedAppointments.has(appointment.appointmentId),
            );
            const sortedAppts = [...(checkedIn.content || checkedIn), ...resumable].sort((a: any, b: any) =>
                (a.queueNum || 0) - (b.queueNum || 0)
            );
            setAppointments(sortedAppts);
        } catch (error) {
            console.error("Error fetching queue data:", error);
        }
    };

    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                await fetchQueueData();

                // Fetch available services & lab tests
                const servs = await getMedicalServices();
                setAvailableServices(servs || []);

                const labs = await getLabTests();
                setAvailableLabTests(labs || []);
            } catch (error) {
                console.error("Error loading clinical references:", error);
            } finally {
                setLoading(false);
            }
        };
        fetchInitialData();
    }, []);

    const handleSelectPatient = async (appt: any) => {
        try {
            if (appt.status === 'CHECKED_IN') {
                await startAppointment(appt.appointmentId);
            }
            
            setSelectedAppt(appt);
            setActiveTab('clinical'); // Reset workspace tab
            // Clear old inputs
            setInitialDiagnosis('');
            setClinicalNotes('');
            setTreatmentPlan('');
            setSelectedServices([]);
            setSelectedLabTests([]);
            setCurrentServiceId('');
            setCurrentLabTestId('');
            toast.success(`Đã bắt đầu ca khám cho bệnh nhân: ${appt.patientName}`);
        } catch (error: any) {
            console.error("Error starting ca khám:", error);
            const errorMsg = error?.response?.data?.message || "Không thể bắt đầu ca khám";
            toast.error(errorMsg);
        }
    };

    const handleAddService = () => {
        if (!currentServiceId) return;
        const found = availableServices.find(s => s.medServiceId === Number(currentServiceId));
        if (found && !selectedServices.some(s => s.medServiceId === found.medServiceId)) {
            setSelectedServices([...selectedServices, found]);
        }
        setCurrentServiceId('');
    };

    const handleRemoveService = (id: number) => {
        setSelectedServices(selectedServices.filter(s => s.medServiceId !== id));
    };

    const handleAddLabTest = () => {
        if (!currentLabTestId) return;
        const found = availableLabTests.find(l => l.labTestId === Number(currentLabTestId));
        if (found && !selectedLabTests.some(l => l.labTestId === found.labTestId)) {
            setSelectedLabTests([...selectedLabTests, found]);
        }
        setCurrentLabTestId('');
    };

    const handleRemoveLabTest = (id: number) => {
        setSelectedLabTests(selectedLabTests.filter(l => l.labTestId !== id));
    };

    const handleCreateRecord = async () => {
        if (!selectedAppt) return;
        if (!initialDiagnosis.trim()) {
            toast.error("Vui lòng nhập chẩn đoán sơ bộ");
            return;
        }

        setSubmitting(true);
        try {
            // 1. Create EMR
            const createdRecord = await createMedicalRecordFromAppointment(selectedAppt.appointmentId, {
                initialDiagnosis,
                clinicalNotes,
                treatmentPlan
            });

            // 2. Prescribe services (if any)
            if (selectedServices.length > 0) {
                await createMedicalServiceRequest({
                    medRecordId: createdRecord.medicalRecordId,
                    medServiceIds: selectedServices.map(s => s.medServiceId),
                    note: "Chỉ định cận lâm sàng"
                });
            }

            // 3. Prescribe lab tests (if any)
            if (selectedLabTests.length > 0) {
                await createLabTestRequest({
                    medRecordId: createdRecord.medicalRecordId,
                    labTestIds: selectedLabTests.map(l => l.labTestId),
                    note: "Chỉ định xét nghiệm"
                });
            }

            toast.success("Đã tạo bệnh án và gửi chỉ định cận lâm sàng thành công!");
            
            // Clear selected patient & form states
            setSelectedAppt(null);
            setActiveTab('clinical');
            setInitialDiagnosis('');
            setClinicalNotes('');
            setTreatmentPlan('');
            setSelectedServices([]);
            setSelectedLabTests([]);

            // Refresh queue list
            await fetchQueueData();
        } catch (error) {
            console.error("Error creating medical record:", error);
            toast.error("Gặp lỗi trong quá trình tạo bệnh án");
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-600"></div>
                <p className="text-slate-500 font-medium animate-pulse">Đang tải danh sách chờ...</p>
            </div>
        );
    }

    return (
        <div className="p-4 md:p-6 max-w-7xl mx-auto flex flex-col animate-fade-in pb-12">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b border-slate-100 pb-4 mb-6">
                <div>
                    <h1 className="text-2xl font-black text-slate-800 tracking-tight">Tiếp Nhận Khám Bệnh</h1>
                    <p className="text-slate-500 font-medium text-sm">Danh sách bệnh nhân đang xếp hàng chờ và khu vực tạo bệnh án điện tử (EMR) trực tiếp</p>
                </div>
                <div className="text-left md:text-right bg-slate-50 border border-slate-200/50 px-5 py-3 rounded-2xl">
                    <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-widest">Bác sĩ phụ trách</span>
                    <span className="text-base font-black text-indigo-600">{doctorInfo?.fullName}</span>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Waiting Queue Table */}
                <div className={`transition-all duration-300 ${selectedAppt ? 'lg:col-span-4' : 'lg:col-span-12'}`}>
                    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
                        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/20">
                            <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                                <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                                </svg>
                                Bệnh nhân chờ khám ({appointments.length})
                            </h3>
                            <span className="px-3 py-1 bg-amber-50 border border-amber-200/55 text-amber-700 rounded-full text-xs font-bold uppercase tracking-wider">
                                Trực tuyến
                            </span>
                        </div>

                        {appointments.length > 0 ? (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 font-bold text-[10px] uppercase tracking-widest">
                                            <th className="py-4 px-4 text-center w-16">STT</th>
                                            <th className="py-4 px-4">Tên bệnh nhân</th>
                                            {!selectedAppt && (
                                                <>
                                                    <th className="py-4 px-4">Mã BN</th>
                                                    <th className="py-4 px-4">Check-in lúc</th>
                                                    <th className="py-4 px-4">Loại hình khám</th>
                                                </>
                                            )}
                                            <th className="py-4 px-4 text-right w-32">Hành động</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700 text-sm">
                                        {appointments.map((appt) => {
                                            const isSelected = selectedAppt?.appointmentId === appt.appointmentId;
                                            return (
                                                <tr key={appt.appointmentId} className={`transition-colors ${isSelected ? 'bg-indigo-50/70 hover:bg-indigo-50' : 'hover:bg-slate-50/50'}`}>
                                                    <td className="py-4 px-4 text-center">
                                                        <span className={`inline-flex w-7 h-7 items-center justify-center font-black rounded-lg text-xs border ${
                                                            isSelected 
                                                            ? 'bg-indigo-600 border-indigo-600 text-white' 
                                                            : 'bg-indigo-50 border-indigo-100 text-indigo-600'
                                                        }`}>
                                                            {appt.queueNum}
                                                        </span>
                                                    </td>
                                                    <td className="py-4 px-4">
                                                        <div className="font-black text-slate-800 text-sm leading-tight">{appt.patientName}</div>
                                                        {selectedAppt && (
                                                            <div className="text-[11px] text-slate-400 mt-0.5">{appt.patientId} • {appt.feeName}</div>
                                                        )}
                                                    </td>
                                                    {!selectedAppt && (
                                                        <>
                                                            <td className="py-4 px-4 font-bold text-slate-500">
                                                                {appt.patientId || 'N/A'}
                                                            </td>
                                                            <td className="py-4 px-4 text-slate-500">
                                                                {appt.checkedInAt ? new Date(appt.checkedInAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : 'N/A'}
                                                            </td>
                                                            <td className="py-4 px-4 text-slate-500">
                                                                <span className="px-2.5 py-1 bg-indigo-50 border border-indigo-100 rounded-xl text-xs font-bold text-indigo-600">
                                                                    {appt.feeName || 'Khám lâm sàng'}
                                                                </span>
                                                            </td>
                                                        </>
                                                    )}
                                                    <td className="py-4 px-4 text-right">
                                                        <button
                                                            onClick={() => handleSelectPatient(appt)}
                                                            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all active:scale-95 flex items-center justify-center gap-1.5 ml-auto ${
                                                                isSelected
                                                                ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-600/10'
                                                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                                            }`}
                                                        >
                                                            {isSelected ? 'Đang chọn' : appt.status === 'IN_PROGRESS' ? 'Tiếp tục khám' : 'Chọn khám'}
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="py-20 bg-slate-50/50 flex flex-col items-center justify-center text-slate-400">
                                <svg className="w-12 h-12 mb-3 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                                </svg>
                                <p className="text-sm font-bold text-slate-700">Không có bệnh nhân chờ</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Right: Active EMR Workspace Area */}
                {selectedAppt ? (
                    <div className="lg:col-span-8 space-y-6 animate-slide-in">
                        {/* Selected Patient Banner */}
                        <div className="bg-gradient-to-r from-indigo-50 to-indigo-100/50 rounded-3xl border border-indigo-100 p-5 shadow-sm">
                            <div className="flex justify-between items-start">
                                <div>
                                    <span className="text-[10px] font-bold text-indigo-600 block uppercase tracking-widest">ĐANG THỰC HIỆN KHÁM LÂM SÀNG</span>
                                    <h3 className="text-xl font-black text-slate-800 mt-1">
                                        {selectedAppt.patientName}
                                    </h3>
                                    <p className="text-slate-500 text-xs font-semibold mt-1">
                                        MÃ BỆNH NHÂN: <span className="text-indigo-600 font-bold">{selectedAppt.patientId}</span> | BIỂU PHÍ: <span className="font-bold text-slate-700">{selectedAppt.feeName}</span>
                                    </p>
                                </div>
                                <button 
                                    onClick={() => setSelectedAppt(null)}
                                    className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-600 transition-all active:scale-95 shadow-sm"
                                >
                                    Đóng hồ sơ
                                </button>
                            </div>

                            {selectedAppt.initialSymptoms && (
                                <div className="mt-4 p-4 bg-white/70 border border-indigo-100/40 rounded-2xl">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider mb-1">Triệu chứng ban đầu (Lễ tân ghi nhận)</span>
                                    <p className="text-slate-700 text-xs italic font-semibold">"{selectedAppt.initialSymptoms}"</p>
                                </div>
                            )}
                        </div>

                        {/* EMR Workspace Card */}
                        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden p-6 space-y-6">
                            
                            {/* Tab Switcher */}
                            <div className="flex flex-wrap border-b border-slate-100 bg-slate-50/50 p-1.5 rounded-2xl gap-1">
                                <button
                                    onClick={() => setActiveTab('clinical')}
                                    className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black transition-all ${
                                        activeTab === 'clinical'
                                        ? 'bg-white text-indigo-600 shadow-sm border border-slate-200/50'
                                        : 'text-slate-500 hover:text-slate-800 hover:bg-white/40'
                                    }`}
                                >
                                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    Lâm Sàng (EMR)
                                </button>
                                <button
                                    onClick={() => setActiveTab('services')}
                                    className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black transition-all ${
                                        activeTab === 'services'
                                        ? 'bg-white text-indigo-600 shadow-sm border border-slate-200/50'
                                        : 'text-slate-500 hover:text-slate-800 hover:bg-white/40'
                                    }`}
                                >
                                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 13a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                                    </svg>
                                    Chỉ Định Dịch Vụ
                                </button>
                                <button
                                    onClick={() => setActiveTab('labs')}
                                    className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black transition-all ${
                                        activeTab === 'labs'
                                        ? 'bg-white text-indigo-600 shadow-sm border border-slate-200/50'
                                        : 'text-slate-500 hover:text-slate-800 hover:bg-white/40'
                                    }`}
                                >
                                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                                    </svg>
                                    Chỉ Định Xét Nghiệm
                                </button>
                                <button
                                    onClick={() => setActiveTab('summary')}
                                    className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black transition-all ${
                                        activeTab === 'summary'
                                        ? 'bg-white text-indigo-600 shadow-sm border border-slate-200/50'
                                        : 'text-slate-500 hover:text-slate-800 hover:bg-white/40'
                                    }`}
                                >
                                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                                    </svg>
                                    Kết Luận & Tổng Hợp
                                </button>
                            </div>

                            {/* Tab Content Area */}
                            <div className="min-h-[280px]">
                                {/* Tab 1: Clinical (EMR) */}
                                {activeTab === 'clinical' && (
                                    <div className="space-y-4 animate-fade-in">
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Chẩn đoán sơ bộ *</label>
                                            <textarea
                                                value={initialDiagnosis}
                                                onChange={(e) => setInitialDiagnosis(e.target.value)}
                                                disabled={submitting}
                                                rows={4}
                                                className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none font-semibold text-slate-800 text-sm transition-all"
                                                placeholder="Nhập chẩn đoán sơ bộ cận lâm sàng..."
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Ghi chú lâm sàng</label>
                                                <textarea
                                                    value={clinicalNotes}
                                                    onChange={(e) => setClinicalNotes(e.target.value)}
                                                    disabled={submitting}
                                                    rows={4}
                                                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none font-semibold text-slate-800 text-sm transition-all"
                                                    placeholder="Ghi nhận triệu chứng lâm sàng khám thấy..."
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Hướng điều trị / Phác đồ</label>
                                                <textarea
                                                    value={treatmentPlan}
                                                    onChange={(e) => setTreatmentPlan(e.target.value)}
                                                    disabled={submitting}
                                                    rows={4}
                                                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none font-semibold text-slate-800 text-sm transition-all"
                                                    placeholder="Hướng xử trí tiếp theo..."
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Tab 2: Medical Services */}
                                {activeTab === 'services' && (
                                    <div className="space-y-5 animate-fade-in">
                                        <div className="bg-slate-50 border border-slate-200/50 rounded-2xl p-4 space-y-3">
                                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Chỉ định Dịch vụ / Cận lâm sàng</label>
                                            <div className="flex gap-2">
                                                <select 
                                                    value={currentServiceId}
                                                    onChange={(e) => setCurrentServiceId(e.target.value)}
                                                    className="flex-1 px-4 py-3 rounded-xl border border-slate-200 outline-none focus:border-indigo-600 font-bold text-slate-700 text-sm bg-white"
                                                >
                                                    <option value="">-- Chọn dịch vụ kỹ thuật --</option>
                                                    {availableServices.map(s => (
                                                        <option key={s.medServiceId} value={s.medServiceId}>
                                                            {s.medicalServiceName} ({s.price.toLocaleString()} đ)
                                                        </option>
                                                    ))}
                                                </select>
                                                <button 
                                                    onClick={handleAddService}
                                                    className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-95 rounded-xl font-bold text-white text-sm transition-all shadow-md shadow-indigo-600/10"
                                                >
                                                    Thêm
                                                </button>
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Dịch vụ đã chọn ({selectedServices.length})</label>
                                            {selectedServices.length > 0 ? (
                                                <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden bg-white">
                                                    {selectedServices.map(s => (
                                                        <div key={s.medServiceId} className="flex justify-between items-center px-4 py-3 hover:bg-slate-50/50 transition-colors">
                                                            <div>
                                                                <span className="font-bold text-slate-800 text-sm block">{s.medicalServiceName}</span>
                                                                <span className="text-xs text-indigo-600 font-black">{s.price.toLocaleString()} đ</span>
                                                            </div>
                                                            <button 
                                                                onClick={() => handleRemoveService(s.medServiceId)}
                                                                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-black text-rose-600 transition-colors"
                                                            >
                                                                Xóa chỉ định
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="text-center py-10 border-2 border-dashed border-slate-150 rounded-2xl text-slate-400 text-xs font-bold bg-slate-50/30">
                                                    Chưa có dịch vụ kỹ thuật nào được chọn
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Tab 3: Lab Tests */}
                                {activeTab === 'labs' && (
                                    <div className="space-y-5 animate-fade-in">
                                        <div className="bg-slate-50 border border-slate-200/50 rounded-2xl p-4 space-y-3">
                                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Chỉ định Xét nghiệm (Lab Tests)</label>
                                            <div className="flex gap-2">
                                                <select 
                                                    value={currentLabTestId}
                                                    onChange={(e) => setCurrentLabTestId(e.target.value)}
                                                    className="flex-1 px-4 py-3 rounded-xl border border-slate-200 outline-none focus:border-indigo-600 font-bold text-slate-700 text-sm bg-white"
                                                >
                                                    <option value="">-- Chọn xét nghiệm --</option>
                                                    {availableLabTests.map(l => (
                                                        <option key={l.labTestId} value={l.labTestId}>
                                                            {l.labTestName} ({l.price.toLocaleString()} đ)
                                                        </option>
                                                    ))}
                                                </select>
                                                <button 
                                                    onClick={handleAddLabTest}
                                                    className="px-6 py-3 bg-violet-600 hover:bg-violet-700 active:scale-95 rounded-xl font-bold text-white text-sm transition-all shadow-md shadow-violet-600/10"
                                                >
                                                    Thêm
                                                </button>
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Xét nghiệm đã chọn ({selectedLabTests.length})</label>
                                            {selectedLabTests.length > 0 ? (
                                                <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden bg-white">
                                                    {selectedLabTests.map(l => (
                                                        <div key={l.labTestId} className="flex justify-between items-center px-4 py-3 hover:bg-slate-50/50 transition-colors">
                                                            <div>
                                                                <span className="font-bold text-slate-800 text-sm block">{l.labTestName}</span>
                                                                <span className="text-xs text-violet-600 font-black">{l.price.toLocaleString()} đ</span>
                                                            </div>
                                                            <button 
                                                                onClick={() => handleRemoveLabTest(l.labTestId)}
                                                                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 rounded-lg text-xs font-black text-rose-600 transition-colors"
                                                            >
                                                                Xóa chỉ định
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="text-center py-10 border-2 border-dashed border-slate-150 rounded-2xl text-slate-400 text-xs font-bold bg-slate-50/30">
                                                    Chưa có xét nghiệm nào được chọn
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Tab 4: Summary & Finish */}
                                {activeTab === 'summary' && (
                                    <div className="space-y-6 animate-fade-in">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            {/* Final Treatment Plan */}
                                            <div>
                                                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Hướng điều trị / Phác đồ</label>
                                                <textarea
                                                    value={treatmentPlan}
                                                    onChange={(e) => setTreatmentPlan(e.target.value)}
                                                    disabled={submitting}
                                                    rows={5}
                                                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none font-semibold text-slate-800 text-sm transition-all"
                                                    placeholder="Hướng xử trí tiếp theo cho bệnh nhân..."
                                                />
                                            </div>

                                            {/* Summary Summary Block */}
                                            <div className="bg-slate-50 border border-slate-200/50 rounded-2xl p-5 space-y-4">
                                                <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider border-b border-slate-200 pb-2 flex items-center gap-1.5">
                                                    <svg className="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" />
                                                    </svg>
                                                    Tóm tắt đơn chỉ định EMR
                                                </h4>
                                                
                                                <div className="space-y-3 max-h-[160px] overflow-y-auto pr-1">
                                                    {selectedServices.length > 0 && (
                                                        <div>
                                                            <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">Cận lâm sàng ({selectedServices.length})</span>
                                                            <div className="text-xs font-semibold text-slate-700 pl-2 mt-1">
                                                                {selectedServices.map(s => s.medicalServiceName).join(', ')}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {selectedLabTests.length > 0 && (
                                                        <div>
                                                            <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">Xét nghiệm ({selectedLabTests.length})</span>
                                                            <div className="text-xs font-semibold text-slate-700 pl-2 mt-1">
                                                                {selectedLabTests.map(l => l.labTestName).join(', ')}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {selectedServices.length === 0 && selectedLabTests.length === 0 && (
                                                        <div className="text-slate-400 italic text-xs py-4 text-center">Không có dịch vụ/xét nghiệm nào được chỉ định thêm.</div>
                                                    )}
                                                </div>

                                                <div className="border-t border-slate-200 pt-3 flex justify-between items-center bg-slate-100/30 -mx-5 -mb-5 p-4 rounded-b-2xl">
                                                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider">Tổng giá trị tạm tính:</span>
                                                    <span className="text-base font-black text-indigo-650">
                                                        {((selectedServices.reduce((sum, s) => sum + s.price, 0)) + 
                                                          (selectedLabTests.reduce((sum, l) => sum + l.price, 0))).toLocaleString()} đ
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Final Submission Block */}
                                        <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                                            <button
                                                onClick={() => setSelectedAppt(null)}
                                                disabled={submitting}
                                                className="px-5 py-3 bg-slate-100 text-slate-700 rounded-xl font-bold hover:bg-slate-200 active:scale-95 transition-all text-xs disabled:opacity-50"
                                            >
                                                Hủy bỏ
                                            </button>
                                            <button
                                                onClick={handleCreateRecord}
                                                disabled={submitting}
                                                className="px-6 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-md shadow-indigo-600/10 hover:shadow-lg hover:shadow-indigo-600/20 active:scale-95 transition-all text-xs flex items-center gap-2 disabled:opacity-50"
                                            >
                                                {submitting ? 'Đang tạo bệnh án...' : 'Tạo bệnh án & Gửi chỉ định'}
                                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                                                </svg>
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Tab Navigation Footer Helper */}
                            <div className="flex justify-between items-center pt-4 border-t border-slate-100 mt-6">
                                {activeTab !== 'clinical' ? (
                                    <button
                                        onClick={() => {
                                            if (activeTab === 'summary') setActiveTab('labs');
                                            else if (activeTab === 'labs') setActiveTab('services');
                                            else if (activeTab === 'services') setActiveTab('clinical');
                                        }}
                                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-700 flex items-center gap-1.5 transition-all active:scale-95"
                                    >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                                        </svg>
                                        Quay lại
                                    </button>
                                ) : (
                                    <div />
                                )}

                                {activeTab !== 'summary' && (
                                    <button
                                        onClick={() => {
                                            if (activeTab === 'clinical') setActiveTab('services');
                                            else if (activeTab === 'services') setActiveTab('labs');
                                            else if (activeTab === 'labs') setActiveTab('summary');
                                        }}
                                        className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 transition-all active:scale-95 shadow-sm shadow-indigo-600/10 ml-auto"
                                    >
                                        Tiếp theo
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                                        </svg>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="lg:col-span-8 bg-white border border-slate-200/80 rounded-3xl p-12 flex flex-col items-center justify-center text-center shadow-sm min-h-[400px]">
                        <div className="w-20 h-20 bg-indigo-50 rounded-full flex items-center justify-center text-indigo-600 mb-4 animate-pulse">
                            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                        </div>
                        <h3 className="text-lg font-black text-slate-800">Bắt Đầu Khám Lâm Sàng</h3>
                        <p className="text-slate-500 text-sm max-w-md mt-2 font-semibold">Vui lòng chọn một bệnh nhân từ danh sách hàng chờ bên trái để mở hồ sơ EMR và thực hiện khám chẩn đoán.</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AppointmentSelectionPage;
