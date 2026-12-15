import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getMedicalRecords } from '../../services/medicalRecordService';
import { getPrescriptionByMedicalRecordId } from '../../services/prescriptionService';
import toast from 'react-hot-toast';

const MyPrescriptionsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const recordIdParam = searchParams.get('recordId');

  const [loading, setLoading] = useState(true);
  const [prescriptions, setPrescriptions] = useState<any[]>([]);

  useEffect(() => {
    fetchPrescriptions();
  }, []);

  const fetchPrescriptions = async () => {
    try {
      setLoading(true);
      const recordsResponse = await getMedicalRecords();
      const records = recordsResponse.data || recordsResponse;
      
      if (!Array.isArray(records)) {
        setPrescriptions([]);
        return;
      }

      // Loop through records to fetch their prescription details
      const listData: any[] = [];
      for (const record of records) {
        if (record.status !== 'COMPLETED') continue;

        const d = record.appointmentDate ? new Date(record.appointmentDate) : null;
        const dateStr = d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : 'N/A';

        let meds: any[] = [];
        try {
          const presRes = await getPrescriptionByMedicalRecordId(record.medicalRecordId);
          const presData = presRes.data || presRes;
          
          if (presData && presData.prescriptionDetails) {
            meds = presData.prescriptionDetails.map((detail: any) => ({
              name: detail.medicineName,
              usage: detail.instructions || `${detail.quantity} ${detail.unit}`,
              quantity: detail.quantity,
              unit: detail.unit
            }));
          }
        } catch (err) {
          console.warn('No prescription or error for record', record.medicalRecordId, err);
        }

        // Only add if there are medicines prescribed
        if (meds.length > 0) {
          listData.push({
            recordId: record.medicalRecordId,
            date: dateStr,
            doctor: record.doctorName || 'Bác sĩ phụ trách',
            diagnosis: record.initialDiagnosis || 'Chẩn đoán lâm sàng',
            medicines: meds
          });
        }
      }

      setPrescriptions(listData);
    } catch (error) {
      console.error('Error fetching prescriptions:', error);
      toast.error('Không thể tải danh sách đơn thuốc.');
    } finally {
      setLoading(false);
    }
  };

  const handleClearFilter = () => {
    setSearchParams({});
  };

  const filteredPrescriptions = recordIdParam 
    ? prescriptions.filter(p => p.recordId.toString() === recordIdParam)
    : prescriptions;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 text-slate-800 animate-fade-in">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Đơn thuốc của tôi</h2>
          <p className="text-xs text-slate-450 font-medium mt-1">Danh sách chi tiết thuốc và liều lượng từ bác sĩ phụ trách</p>
        </div>
        {recordIdParam && (
          <button 
            onClick={handleClearFilter}
            className="px-3.5 py-2 text-xs font-bold bg-indigo-50 text-indigo-650 rounded-xl hover:bg-indigo-100 transition-colors shadow-sm"
          >
            Tất cả đơn thuốc
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center p-12">
          <div className="w-8 h-8 rounded-full border-4 border-indigo-650 border-t-transparent animate-spin"></div>
        </div>
      ) : filteredPrescriptions.length === 0 ? (
        <div className="text-center p-12 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200 flex flex-col items-center justify-center gap-3">
          <p className="text-slate-400 font-bold text-sm">
            {recordIdParam 
              ? `Không tìm thấy đơn thuốc nào cho hồ sơ y tế ${recordIdParam}.`
              : 'Bạn chưa được kê đơn thuốc nào.'}
          </p>
          {recordIdParam && (
            <button 
              onClick={handleClearFilter}
              className="text-xs font-black text-indigo-600 hover:underline"
            >
              Xem tất cả đơn thuốc
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {filteredPrescriptions.map((pres) => (
            <div 
              key={pres.recordId}
              className={`bg-white rounded-3xl border transition-all overflow-hidden ${
                recordIdParam 
                  ? 'border-indigo-400 ring-2 ring-indigo-50 shadow-md' 
                  : 'border-slate-150 shadow-sm hover:border-slate-200 hover:shadow-md'
              }`}
            >
              {/* Header card info */}
              <div className="bg-slate-50/50 p-5 border-b border-slate-100 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>
                  </div>
                  <div>
                    <h3 className="font-black text-slate-800 text-sm">Đơn Thuốc {pres.recordId}</h3>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Ngày kê: {pres.date}</p>
                  </div>
                </div>

                <div className="text-right sm:text-right">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Bác sĩ kê toa</span>
                  <span className="text-xs font-black text-indigo-650">BS. {pres.doctor}</span>
                </div>
              </div>

              {/* Main Content info */}
              <div className="p-6 space-y-5">
                <div className="bg-slate-50/30 rounded-2xl p-4 border border-slate-100 shadow-inner">
                  <p className="text-[10px] font-black text-indigo-650 uppercase tracking-widest mb-1">Chẩn đoán lâm sàng</p>
                  <p className="text-sm font-semibold text-slate-700 leading-relaxed">{pres.diagnosis}</p>
                </div>

                <div>
                  <h4 className="text-xs font-black text-slate-450 uppercase tracking-wider mb-3 border-b border-slate-100 pb-2">Danh sách thuốc chỉ định</h4>
                  <ul className="space-y-3">
                    {pres.medicines.map((med: any, idx: number) => (
                      <li 
                        key={idx}
                        className="flex justify-between items-start bg-white p-4 rounded-2xl border border-slate-150 shadow-sm hover:border-slate-200 transition-colors"
                      >
                        <div className="flex gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center text-slate-450 shrink-0 mt-0.5 font-bold text-xs border border-slate-200">
                            {idx + 1}
                          </div>
                          <div>
                            <span className="font-bold text-sm text-slate-800 block mb-0.5">{med.name}</span>
                            <span className="text-xs text-slate-500 font-medium">Hướng dẫn: {med.usage}</span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-xs font-black text-slate-800 bg-slate-100 px-3 py-1 rounded-xl">
                            {med.quantity} {med.unit}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyPrescriptionsPage;
