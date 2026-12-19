import React, { useState, useEffect } from 'react';
import { getPrescriptions, dispensePrescription, getMedicineLots, recordPrescriptionCashPayment } from '../../services/prescriptionService';
import { getMedicalRecords } from '../../services/medicalRecordService';
import { getPatientById } from '../../services/patientService';
import toast from 'react-hot-toast';
import { toLocalDateString } from '../../utils/date';

// The API only lists active prescriptions and dispensing deactivates one, so the
// dispense history is kept in this browser.
const DISPENSE_HISTORY_KEY = 'pharmacist.dispenseHistory';
const DISPENSE_HISTORY_LIMIT = 50;

const readDispenseHistory = (): any[] => {
  try {
    const raw = localStorage.getItem(DISPENSE_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveDispenseHistory = (entry: any): any[] => {
  const next = [entry, ...readDispenseHistory().filter((p: any) => p.prescriptionId !== entry.prescriptionId)]
    .slice(0, DISPENSE_HISTORY_LIMIT);
  localStorage.setItem(DISPENSE_HISTORY_KEY, JSON.stringify(next));
  return next;
};

const PrescriptionDispensingPage: React.FC = () => {
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [historyPrescriptions, setHistoryPrescriptions] = useState<any[]>(readDispenseHistory);
  const [medicalRecords, setMedicalRecords] = useState<any[]>([]);
  const [lots, setLots] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedPrescription, setSelectedPrescription] = useState<any>(null);
  const [patientDetails, setPatientDetails] = useState<any>(null);
  
  const [dispenseValues, setDispenseValues] = useState<{ [key: number]: number }>({});
  const [autoPrint, setAutoPrint] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setErrorMsg(null);
      
      const [prescRes, medRecRes, lotsRes] = await Promise.all([
        getPrescriptions(),
        getMedicalRecords(),
        getMedicineLots()
      ]);

      const allPrescriptions = prescRes.data || prescRes || [];
      // Filter active (pending) prescriptions
      const activePrescriptions = allPrescriptions.filter((p: any) => p.active !== false);
      const records = medRecRes.data || medRecRes || [];
      const allLots = lotsRes.data || lotsRes || [];

      setPrescriptions(activePrescriptions);
      setMedicalRecords(records);
      setLots(allLots);

      // Preserve selection if possible, otherwise select first
      if (activePrescriptions.length > 0) {
        setSelectedPrescription((prev: any) => {
          if (prev) {
            const stillActive = activePrescriptions.find((p: any) => p.prescriptionId === prev.prescriptionId);
            if (stillActive) return stillActive;
          }
          return activePrescriptions[0];
        });
      } else {
        setSelectedPrescription(null);
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg("Không thể tải dữ liệu từ server. Vui lòng kiểm tra kết nối.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    // Lắng nghe sự kiện WebSocket để cập nhật danh sách đơn thuốc real-time
    const handleWsUpdate = (event: any) => {
      const message = event.detail;
      if (message && (message.type === 'PRESCRIPTION_UPDATE' || message.type === 'PRESCRIPTION')) {
        toast.success("🔔 Có đơn thuốc mới vừa được bác sĩ kê (Real-time)!", {
          duration: 5000,
          position: 'top-right',
        });
        loadData(true);
      }
    };

    window.addEventListener('ws-update', handleWsUpdate);

    // Cơ chế Polling tự động làm mới sau mỗi 5 giây phòng trường hợp mất kết nối hoặc không có WebSocket
    const interval = setInterval(() => {
      loadData(true);
    }, 5000);

    return () => {
      window.removeEventListener('ws-update', handleWsUpdate);
      clearInterval(interval);
    };
  }, []);

  // Fetch patient details for selected prescription
  useEffect(() => {
    if (selectedPrescription) {
      const record = medicalRecords.find((r: any) => r.medicalRecordId === selectedPrescription.medicalRecordId);
      if (record && record.patientId) {
        getPatientById(record.patientId)
          .then((res: any) => {
            setPatientDetails(res.data || res);
          })
          .catch((err: any) => {
            console.error("Error fetching patient details:", err);
            setPatientDetails(null);
          });
      } else {
        setPatientDetails(null);
      }

      // Initialize dispense quantity inputs
      const initialValues: { [key: number]: number } = {};
      if (selectedPrescription.details) {
        selectedPrescription.details.forEach((detail: any) => {
          initialValues[detail.medicineId] = detail.quantity;
        });
      }
      setDispenseValues(initialValues);
      setErrorMsg(null);
      setSuccessMsg(null);
    } else {
      setPatientDetails(null);
      setDispenseValues({});
    }
  }, [selectedPrescription, medicalRecords]);

  const getMedicineStock = (medicineId: number) => {
    const todayStr = toLocalDateString();
    return lots
      .filter((lot: any) => lot.medicineId === medicineId && lot.active !== false && lot.isActive !== 0 && (!lot.expiryDate || lot.expiryDate >= todayStr))
      .reduce((sum: number, lot: any) => sum + lot.quantity, 0);
  };

  const getMedicalRecordForPrescription = (medRecId: number) => {
    return medicalRecords.find((r: any) => r.medicalRecordId === medRecId);
  };

  const calculateAge = (dobString: string) => {
    if (!dobString) return "";
    const birthDate = new Date(dobString);
    const difference = Date.now() - birthDate.getTime();
    const ageDate = new Date(difference);
    return Math.abs(ageDate.getUTCFullYear() - 1970) + " tuổi";
  };

  const handleCashPayment = async () => {
    if (!selectedPrescription) return;
    try {
      setSubmitting(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      await recordPrescriptionCashPayment(selectedPrescription.prescriptionId);
      toast.success("💵 Đã xác nhận thanh toán tiền mặt đơn thuốc thành công!");
      await loadData(true);
    } catch (err: any) {
      console.error(err);
      const errMsg = err.response?.data?.message || err.message || "Đã xảy ra lỗi khi ghi nhận thanh toán.";
      setErrorMsg(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDispense = async () => {
    if (!selectedPrescription) return;
    try {
      setSubmitting(true);
      setErrorMsg(null);
      setSuccessMsg(null);

      // Call Backend dispense API with Pessimistic Lock
      const dispensed = await dispensePrescription(selectedPrescription.prescriptionId);
      const record = getMedicalRecordForPrescription(selectedPrescription.medicalRecordId);
      setHistoryPrescriptions(saveDispenseHistory({
        ...selectedPrescription,
        ...(dispensed && typeof dispensed === 'object' ? dispensed : {}),
        active: false,
        dispensedAt: new Date().toISOString(),
        patientName: record?.patientName,
        doctorName: record?.doctorName,
      }));
      
      setSuccessMsg(`Đã cấp phát thành công đơn thuốc #${selectedPrescription.prescriptionId} cho bệnh nhân!`);
      
      if (autoPrint) {
        console.log("Auto-printing label for prescription:", selectedPrescription.prescriptionId);
      }

      // Reload data to update list and stock levels
      await loadData();
    } catch (err: any) {
      console.error(err);
      const errMsg = err.response?.data?.message || err.message || "Đã xảy ra lỗi khi cấp phát đơn thuốc.";
      setErrorMsg(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  // Check if there is any low stock warning for selected prescription
  const hasLowStockWarning = selectedPrescription?.details?.some((detail: any) => {
    const stock = getMedicineStock(detail.medicineId);
    return detail.quantity > stock;
  });

  const isSelectedActive = selectedPrescription && selectedPrescription.active !== false;

  return (
    <div className="flex flex-col space-y-8 animate-fade-in pb-12">
      
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="font-display text-[2rem] font-bold text-on-surface tracking-tight leading-tight">Cấp phát Đơn thuốc</h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">Quản lý hàng đợi và lịch sử cấp phát thuốc an toàn & thời gian thực</p>
        </div>
      </div>
 
      {loading ? (
        <div className="py-20 flex justify-center items-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      ) : (
        <div className="flex flex-col space-y-8">
          
          {/* Active Queue Panel */}
          <div className="h-[600px] relative flex flex-col lg:flex-row gap-6 bg-transparent pb-[80px]">
            
            {/* Left Column: Waiting Queue */}
            <div className="w-full lg:w-[360px] h-full flex-shrink-0 flex flex-col bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low overflow-hidden">
              <div className="p-5 border-b border-surface-container-low flex justify-between items-center bg-surface-container-lowest sticky top-0 z-10">
                <h3 className="font-display font-bold text-lg text-on-surface">Danh sách chờ</h3>
                <span className="bg-primary/10 text-primary font-bold text-[10px] px-2.5 py-1 rounded-full uppercase tracking-widest">
                  {prescriptions.length} Đơn mới
                </span>
              </div>
              
              <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-3">
                {prescriptions.length === 0 ? (
                  <div className="text-center py-8 text-on-surface-variant font-body text-sm">
                    Không có đơn thuốc nào đang chờ cấp phát.
                  </div>
                ) : (
                  prescriptions.map(item => {
                    const record = getMedicalRecordForPrescription(item.medicalRecordId);
                    const isActiveSelection = selectedPrescription?.prescriptionId === item.prescriptionId;
                    const timeFormatted = item.createdAt ? new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + " Hôm nay" : "";
                    
                    return (
                      <div 
                        key={item.prescriptionId} 
                        onClick={() => setSelectedPrescription(item)}
                        className={`p-4 rounded-xl border cursor-pointer transition-all ${
                          isActiveSelection 
                            ? 'border-primary bg-primary/5 shadow-sm relative' 
                            : 'border-outline-variant/30 bg-surface-container-lowest hover:border-primary/50'
                        }`}
                      >
                        {isActiveSelection && <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-l-xl"></div>}
                        <div className="flex justify-between items-start mb-2">
                          <span className="font-body text-xs font-bold text-primary">RX-{item.prescriptionId}</span>
                          <span className="font-body text-xs text-on-surface-variant">{timeFormatted}</span>
                        </div>
                        <h4 className="font-display font-bold text-on-surface text-base mb-1">
                          {record?.patientName || "Đang tải..."}
                        </h4>
                        <div className="flex justify-between items-center mt-3">
                          <span className="font-body text-xs text-on-surface-variant">
                            {record?.doctorName || "Đang tải..."}
                          </span>
                          <span className="font-body text-[10px] font-bold text-on-surface-variant bg-surface-container-low px-2 py-1 rounded uppercase tracking-widest">
                            {item.details?.length || 0} loại
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
  
            {/* Right Column: Detailed View */}
            <div className="flex-1 h-full bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low flex flex-col overflow-y-auto custom-scrollbar">
              {selectedPrescription ? (
                <div className="p-6 space-y-6">
                  
                  {/* Error & Success Messages */}
                  {errorMsg && (
                    <div className="bg-error-container/20 border border-error/30 rounded-xl p-4 flex items-start gap-3">
                      <svg className="w-5 h-5 text-error mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                      <div>
                        <p className="font-body text-sm font-bold text-error">Lỗi Cấp phát</p>
                        <p className="font-body text-xs text-error/80 mt-1">{errorMsg}</p>
                      </div>
                    </div>
                  )}
  
                  {successMsg && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 flex items-start gap-3">
                      <svg className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
                      <div>
                        <p className="font-body text-sm font-bold text-emerald-800">Thành công</p>
                        <p className="font-body text-xs text-emerald-700/90 mt-1">{successMsg}</p>
                      </div>
                    </div>
                  )}
  
                  {/* Warning Banner */}
                  {hasLowStockWarning && (
                    <div className="bg-error-container/20 border border-error/30 rounded-xl p-4 flex items-start gap-3">
                      <svg className="w-5 h-5 text-error mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                      <div>
                        <p className="font-body text-sm font-bold text-error">Cảnh báo tồn kho khả dụng thấp</p>
                        <p className="font-body text-xs text-error/80 mt-1">Một số thuốc có yêu cầu vượt quá tồn kho thực tế trong hệ thống. Vui lòng nhập thêm lô mới hoặc báo lại bác sĩ.</p>
                      </div>
                    </div>
                  )}

                  {/* Completed Stamp for Historical Prescription */}
                  {!isSelectedActive && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-5 flex items-center justify-between shadow-sm">
                      <div>
                        <p className="font-body text-sm font-bold text-emerald-800">Đơn thuốc đã hoàn tất</p>
                        <p className="font-body text-xs text-emerald-700/80 mt-1">Đơn thuốc này đã hoàn tất việc cấp phát thuốc cho bệnh nhân và trừ tồn kho lô FIFO tương ứng.</p>
                      </div>
                      <span className="font-display text-sm font-extrabold text-emerald-600 border-4 border-emerald-600 rounded-lg px-4 py-2 uppercase tracking-widest transform rotate-6">
                        ĐÃ CẤP PHÁT
                      </span>
                    </div>
                  )}
  
                  {/* Patient Card */}
                  {(() => {
                    const record = getMedicalRecordForPrescription(selectedPrescription.medicalRecordId);
                    const patientGender = patientDetails?.gender === 'MALE' ? 'Nam' : (patientDetails?.gender === 'FEMALE' ? 'Nữ' : 'Chưa xác định');
                    const patientAge = patientDetails?.dateOfBirth ? calculateAge(patientDetails.dateOfBirth) : "";
  
                    return (
                      <div className="bg-surface-container-low rounded-xl p-5 border border-outline-variant/30">
                        <div className="flex justify-between items-start mb-4 pb-4 border-b border-outline-variant/30">
                           <div>
                             <span className="font-body text-xs font-bold text-primary mb-1 block">RX-{selectedPrescription.prescriptionId}</span>
                             <h2 className="font-display text-xl font-bold text-on-surface">{record?.patientName || "Đang tải..."}</h2>
                             <p className="font-body text-xs text-on-surface-variant mt-1">
                               {patientDetails ? `${patientGender}, ${patientAge}` : "Đang tải chi tiết bệnh nhân..."}
                             </p>
                           </div>
                           <div className="text-right">
                             <p className="font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">Bác sĩ chỉ định</p>
                             <p className="font-body text-sm font-bold text-on-surface">{record?.doctorName || "Đang tải..."}</p>
                             <p className="font-body text-xs text-on-surface-variant mt-0.5">Hồ sơ bệnh án: {selectedPrescription.medicalRecordId}</p>
                           </div>
                        </div>
                        <div>
                          <p className="font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">Chẩn đoán</p>
                          <p className="font-body text-sm font-bold text-on-surface">
                            {record?.clinicalConclusion || record?.initialDiagnosis || "Chưa có chẩn đoán chi tiết"}
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Payment Info Section */}
                  <div className="bg-surface-container-low rounded-xl p-5 border border-outline-variant/30 flex flex-col gap-4">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">Tổng tiền đơn thuốc</p>
                        <p className="font-display text-2xl font-bold text-emerald-600">
                          {selectedPrescription.totalPrice ? `${selectedPrescription.totalPrice.toLocaleString('vi-VN')} đ` : "0 đ"}
                        </p>
                      </div>
                      <div>
                        <p className="font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1 text-right">Trạng thái thanh toán</p>
                        {selectedPrescription.paymentStatus === 'PAID' ? (
                          <span className="font-body text-xs font-bold text-emerald-700 bg-emerald-100 px-3 py-1.5 rounded-full uppercase tracking-widest">
                            🟢 Đã thanh toán
                          </span>
                        ) : (
                          <span className="font-body text-xs font-bold text-error bg-error-container/20 px-3 py-1.5 rounded-full uppercase tracking-widest">
                            🔴 Chờ thanh toán
                          </span>
                        )}
                      </div>
                    </div>

                    {selectedPrescription.paymentStatus !== 'PAID' && isSelectedActive && (
                      <div className="border-t border-outline-variant/30 pt-4 mt-2">
                        <p className="font-body text-xs font-bold text-on-surface mb-3">Phương thức thanh toán đơn thuốc:</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* Option 1: QR Code */}
                          <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/30 flex flex-col items-center justify-center text-center">
                            <p className="font-body text-xs font-bold text-primary mb-2">Cách 1: Chuyển khoản QR (Auto webhook)</p>
                            <img 
                              src={`https://img.vietqr.io/image/mbbank-0939083098-compact2.jpg?amount=${selectedPrescription.totalPrice || 0}&addInfo=PR-${selectedPrescription.prescriptionId}`}
                              alt="VietQR"
                              className="w-36 h-36 object-contain mb-2 border border-outline-variant/30 rounded-lg shadow-sm"
                            />
                            <p className="font-body text-[10px] text-on-surface-variant leading-relaxed">
                              Quét mã QR để tự động thanh toán.<br/>Nội dung bắt buộc: <span className="font-bold text-primary">PR-{selectedPrescription.prescriptionId}</span>
                            </p>
                          </div>

                          {/* Option 2: Cash Payment */}
                          <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/30 flex flex-col items-center justify-center text-center">
                            <p className="font-body text-xs font-bold text-emerald-700 mb-4">Cách 2: Thanh toán Tiền mặt</p>
                            <svg className="w-12 h-12 text-emerald-500 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M12 16V5" /></svg>
                            <button
                              type="button"
                              onClick={handleCashPayment}
                              disabled={submitting}
                              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-body font-bold text-xs py-3 px-4 rounded-xl shadow-md transition-colors flex items-center justify-center gap-2"
                            >
                              💵 Xác nhận tiền mặt đơn thuốc
                            </button>
                            <p className="font-body text-[9px] text-on-surface-variant mt-2 leading-relaxed">
                              Ghi nhận tiền mặt nhận trực tiếp tại quầy dược. Hệ thống sẽ mở khóa đơn thuốc ngay lập tức.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
  
                  {/* Prescription Table */}
                  <div className="border border-outline-variant/30 rounded-xl overflow-hidden">
                    <table className="w-full text-left">
                      <thead className="bg-surface-container-low/50 border-b border-outline-variant/30">
                        <tr>
                          <th className="py-3 px-4 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">Tên thuốc</th>
                          <th className="py-3 px-4 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest text-center">Yêu cầu</th>
                          <th className="py-3 px-4 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest text-center">Tồn khả dụng</th>
                          <th className="py-3 px-4 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest text-center w-32">Cấp phát thực</th>
                          <th className="py-3 px-4 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/30">
                        {selectedPrescription.details?.map((item: any) => {
                          const stock = getMedicineStock(item.medicineId);
                          const isStockDeficient = item.quantity > stock;
                          
                          return (
                            <tr key={item.prescriptionDetailId} className={isStockDeficient ? 'bg-error-container/5' : ''}>
                              <td className="py-4 px-4">
                                <p className="font-display text-sm font-bold text-on-surface">{item.medicineName}</p>
                                <p className="font-body text-[10px] text-on-surface-variant mt-1">
                                  {item.dosage} • {item.frequency} • {item.duration}
                                </p>
                                {item.instruction && (
                                  <p className="font-body text-[10px] text-primary/80 mt-0.5 italic">{item.instruction}</p>
                                )}
                              </td>
                              <td className="py-4 px-4 text-center">
                                <span className="font-body text-base font-bold text-on-surface">{item.quantity}</span>
                                <span className="font-body text-[10px] text-on-surface-variant ml-1 uppercase tracking-widest">ĐVT</span>
                              </td>
                              <td className="py-4 px-4 text-center">
                                <span className={`font-body text-sm font-bold ${isStockDeficient ? 'text-error' : 'text-emerald-600'}`}>
                                  {stock.toLocaleString()}
                                </span>
                              </td>
                              <td className="py-4 px-4 text-center">
                                <input 
                                  type="number" 
                                  disabled
                                  value={dispenseValues[item.medicineId] || item.quantity}
                                  className="w-full text-center bg-surface-container-low border border-outline-variant/50 rounded-lg py-2 font-body text-sm font-bold text-on-surface-variant cursor-not-allowed"
                                />
                              </td>
                              <td className="py-4 px-4">
                                {isStockDeficient ? (
                                  <span className="font-body text-[10px] font-bold text-error uppercase tracking-widest bg-error-container/20 px-2 py-1 rounded">
                                    Thiếu {item.quantity - stock}
                                  </span>
                                ) : (
                                  <span className="font-body text-[10px] font-bold text-emerald-600 uppercase tracking-widest bg-emerald-50 px-2 py-1 rounded">
                                    Đủ hàng (FIFO)
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
  
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 text-on-surface-variant font-body text-sm">
                  Vui lòng chọn một đơn thuốc trong danh sách chờ hoặc lịch sử để bắt đầu xem chi tiết.
                </div>
              )}
            </div>
            
            {/* Sticky Footer inside Queue panel */}
            {selectedPrescription && isSelectedActive && (
              <div className="absolute bottom-0 left-0 right-0 border-t border-outline-variant/20 p-4 bg-surface-container-lowest/90 backdrop-blur-md flex justify-between items-center rounded-b-[24px]">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={autoPrint} 
                    onChange={(e) => setAutoPrint(e.target.checked)}
                    className="w-5 h-5 rounded border-outline-variant text-primary focus:ring-primary"
                  />
                  <span className="font-body text-sm font-medium text-on-surface">Tự động in nhãn thuốc sau khi xác nhận</span>
                </label>
                
                <div className="flex gap-4">
                  <button 
                    onClick={() => setSelectedPrescription(null)}
                    className="px-6 py-3 rounded-xl text-on-surface-variant font-body font-bold text-sm hover:bg-surface-container-low transition-colors"
                  >
                    Hủy chọn
                  </button>
                  <button 
                    onClick={handleDispense}
                    disabled={submitting || hasLowStockWarning || selectedPrescription.paymentStatus !== 'PAID'}
                    className={`px-8 py-3 rounded-xl text-white font-body font-bold text-sm shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all flex items-center gap-2 ${
                      submitting || hasLowStockWarning || selectedPrescription.paymentStatus !== 'PAID'
                        ? 'bg-outline-variant/60 cursor-not-allowed opacity-75' 
                        : 'bg-primary'
                    }`}
                  >
                    {submitting ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                        Đang cấp phát...
                      </>
                    ) : (
                      <>
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
                        {selectedPrescription.paymentStatus !== 'PAID' ? "Chờ Thanh Toán" : "Xác nhận cấp phát"}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
            
          </div>
  
          {/* History Section below queue */}
          <div className="bg-surface-container-lowest rounded-[24px] shadow-ambient border border-surface-container-low p-6">
            <h3 className="font-display font-bold text-lg text-on-surface mb-4 flex items-center gap-2">
              <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
              Lịch sử cấp phát đơn thuốc
            </h3>
            <p className="text-xs text-on-surface-variant -mt-2 mb-4">Các đơn đã cấp phát trên máy này (tối đa {DISPENSE_HISTORY_LIMIT} đơn gần nhất).</p>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low/50">
                  <tr>
                    <th className="py-3.5 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Mã đơn thuốc</th>
                    <th className="py-3.5 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Bệnh nhân</th>
                    <th className="py-3.5 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low">Bác sĩ chỉ định</th>
                    <th className="py-3.5 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Thời gian cấp phát</th>
                    <th className="py-3.5 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-right">Tổng tiền bán</th>
                    <th className="py-3.5 px-6 font-body text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-surface-container-low text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container-low font-body text-sm">
                  {historyPrescriptions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-on-surface-variant text-sm">
                        Chưa có lịch sử đơn thuốc nào được cấp phát.
                      </td>
                    </tr>
                  ) : (
                    historyPrescriptions.map((item) => {
                      const record = getMedicalRecordForPrescription(item.medicalRecordId);
                      const timeFormatted = item.dispensedAt ? new Date(item.dispensedAt).toLocaleString('vi-VN') : item.updatedAt ? new Date(item.updatedAt).toLocaleString('vi-VN') : (item.createdAt ? new Date(item.createdAt).toLocaleString('vi-VN') : "—");
                      
                      return (
                        <tr key={item.prescriptionId} className="hover:bg-surface-container-lowest/80 transition-colors">
                          <td className="py-4 px-6 font-bold text-primary">RX-{item.prescriptionId}</td>
                          <td className="py-4 px-6 font-bold text-on-surface">
                            {item.patientName || record?.patientName || "—"}
                          </td>
                          <td className="py-4 px-6 text-on-surface-variant">
                            {item.doctorName || record?.doctorName || "—"}
                          </td>
                          <td className="py-4 px-6 text-center text-on-surface-variant">
                            {timeFormatted}
                          </td>
                          <td className="py-4 px-6 text-right font-bold text-emerald-600">
                            {item.totalPrice ? `${item.totalPrice.toLocaleString('vi-VN')} đ` : "0 đ"}
                          </td>
                          <td className="py-4 px-6 text-center">
                            <button
                              onClick={() => setSelectedPrescription(item)}
                              className="px-4 py-1.5 rounded-xl bg-primary/10 text-primary font-bold text-xs hover:bg-primary hover:text-white transition-all shadow-sm"
                            >
                              Xem chi tiết
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
  
        </div>
      )}
 
    </div>
  );
};

export default PrescriptionDispensingPage;
