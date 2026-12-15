import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getMedicalRecords } from '../../services/medicalRecordService';
import { getLabTestRequestsByMedicalRecordId, getLabTestResultByRequestId } from '../../services/labService';
import { getMedicalServiceRequests, getMedicalServiceResultByRequestId } from '../../services/medicalServiceService';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { DownloadCloud, Activity, FileText } from 'lucide-react';

const MyLabTestsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const recordIdParam = searchParams.get('recordId');

  const [loading, setLoading] = useState(true);
  const [labTests, setLabTests] = useState<any[]>([]);

  useEffect(() => {
    fetchLabTests();
  }, []);

  // Listen to global WebSocket updates from NotificationContext
  useEffect(() => {
    const handleWsUpdate = (event: any) => {
      const message = event.detail;
      if (message && (
        message.type === 'LAB_TEST_UPDATE' || 
        message.type === 'SERVICE_UPDATE' || 
        message.type === 'RESULT_UPDATE' || 
        message.type === 'MEDICAL_RECORD_UPDATE'
      )) {
        toast.success("Dịch vụ hoặc kết quả xét nghiệm của bạn vừa được cập nhật!");
        fetchLabTests(); // Refresh the list
      }
    };

    window.addEventListener('ws-update', handleWsUpdate);
    return () => {
      window.removeEventListener('ws-update', handleWsUpdate);
    };
  }, []);

  const fetchLabTests = async () => {
    try {
      setLoading(true);
      const recordsResponse = await getMedicalRecords();
      const records = recordsResponse.data || recordsResponse;
      
      if (!Array.isArray(records)) {
        setLabTests([]);
        return;
      }

      const listData: any[] = [];
      for (const record of records) {
        if (record.status !== 'COMPLETED' && record.status !== 'LOCKED') continue;

        const d = record.appointmentDate ? new Date(record.appointmentDate) : null;
        const dateStr = d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : 'N/A';

        const requests: any[] = [];
        
        // 1. Fetch Lab Test Requests
        try {
          const reqRes = await getLabTestRequestsByMedicalRecordId(record.medicalRecordId);
          const reqData = reqRes.data || reqRes;
          
          if (Array.isArray(reqData)) {
            for (const req of reqData) {
              let results: any[] = [];
              const labTestNames = req.items?.map((it: any) => it.labTestName).filter(Boolean).join(', ');
              if (req.status === 'COMPLETED' || req.status === 'RESULT_AVAILABLE') {
                try {
                  const resRes = await getLabTestResultByRequestId(req.labTestRequestId);
                  const resData = resRes.data || resRes;
                  if (Array.isArray(resData)) {
                    results = resData.map((r: any) => ({
                      indicator: labTestNames || 'Kết quả xét nghiệm',
                      result: r.resultData || 'N/A',
                      range: '—',
                      status: 'ĐÃ CÓ KẾT QUẢ'
                    }));
                  } else if (resData && typeof resData === 'object') {
                    results = [{
                      indicator: labTestNames || 'Kết quả xét nghiệm',
                      result: resData.resultData || 'N/A',
                      range: '—',
                      status: 'ĐÃ CÓ KẾT QUẢ'
                    }];
                  }
                } catch (err) {
                  console.warn('Error fetching results for request', req.labTestRequestId, err);
                }
              }

              requests.push({
                requestId: req.labTestRequestId,
                testName: labTestNames || 'Dịch vụ xét nghiệm',
                status: req.status === 'RESULT_AVAILABLE' ? 'COMPLETED' : req.status || 'PENDING',
                results: results,
                type: 'lab'
              });
            }
          }
        } catch (err) {
          console.warn('Error fetching lab tests for record', record.medicalRecordId, err);
        }

        // 2. Fetch Medical Service Requests
        try {
          const serviceRes = await getMedicalServiceRequests({ medRecordId: record.medicalRecordId });
          const serviceData = serviceRes.data?.content || serviceRes.content || (Array.isArray(serviceRes) ? serviceRes : []);
          
          if (Array.isArray(serviceData)) {
            for (const req of serviceData) {
              let results: any[] = [];
              if (req.status === 'RESULT_AVAILABLE' || req.status === 'COMPLETED') {
                try {
                  const resRes = await getMedicalServiceResultByRequestId(req.medServiceRequestId);
                  const resData = resRes.data || resRes;
                  if (resData) {
                    results = [{
                      indicator: 'Kết luận chẩn đoán',
                      result: resData.conclusion || resData.resultData || 'Có kết quả',
                      range: '-',
                      status: 'HOÀN THÀNH'
                    }];
                  }
                } catch (err) {
                  console.warn('Error fetching results for service request', req.medServiceRequestId, err);
                }
              }

              requests.push({
                requestId: req.medServiceRequestId,
                testName: req.items?.map((it: any) => it.medicalServiceName).join(', ') || req.serviceName || 'Dịch vụ kỹ thuật',
                status: req.status === 'RESULT_AVAILABLE' ? 'COMPLETED' : req.status || 'PENDING',
                results: results,
                type: 'service'
              });
            }
          }
        } catch (err) {
          console.warn('Error fetching medical services for record', record.medicalRecordId, err);
        }

        if (requests.length > 0) {
          listData.push({
            recordId: record.medicalRecordId,
            date: dateStr,
            doctor: record.doctorName || 'Bác sĩ chỉ định',
            diagnosis: record.initialDiagnosis || 'Chẩn đoán lâm sàng',
            requests: requests
          });
        }
      }

      setLabTests(listData);
    } catch (error) {
      console.error('Error fetching lab tests:', error);
      toast.error('Không thể tải danh sách kết quả xét nghiệm.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPdf = async (reqId: number, type: 'lab' | 'service', testName: string) => {
    try {
      const endpoint = type === 'lab' 
        ? `/api/lab-test-requests/${reqId}/download-pdf`
        : `/api/medical-service-requests/${reqId}/download-pdf`;

      // The api interceptor already unwraps response.data, so this is the Blob itself.
      const response: unknown = await api.get(endpoint, { responseType: 'blob' });
      const blob = response instanceof Blob
        ? response
        : new Blob([(response as any)?.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `Ket_Qua_${type === 'lab' ? 'XetNghiem' : 'DichVu'}_${reqId}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast.success(`Đã tải xuống kết quả ${testName}`);
    } catch (error) {
      console.error('Error downloading PDF:', error);
      toast.error('File PDF chưa có sẵn hoặc không thể tải xuống lúc này.');
    }
  };

  const handleClearFilter = () => {
    setSearchParams({});
  };

  const filteredLabTests = recordIdParam 
    ? labTests.filter(t => t.recordId.toString() === recordIdParam)
    : labTests;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
      case 'RESULT_AVAILABLE':
        return <span className="px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-700 border border-emerald-200 shadow-sm">Đã Hoàn Thành</span>;
      case 'PENDING':
      case 'NOT_COLLECTED':
        return <span className="px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange-100 text-orange-700 border border-orange-200 shadow-sm">Chờ Lấy Mẫu / Thực Hiện</span>;
      case 'PROCESSING':
      case 'SAMPLE_COLLECTED':
        return <span className="px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-700 border border-purple-200 shadow-sm">Đã Lấy Mẫu / Đang Thực Hiện</span>;
      default:
        return <span className="px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-650 shadow-sm">{status}</span>;
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 text-slate-800 animate-fade-in pb-[100px]">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-tight">Dịch vụ & Xét nghiệm</h2>
          <p className="text-sm text-slate-500 font-medium mt-2">Theo dõi kết quả các chỉ định cận lâm sàng của bạn</p>
        </div>
        {recordIdParam && (
          <button 
            onClick={handleClearFilter}
            className="px-4 py-2.5 text-xs font-bold bg-indigo-50 text-indigo-700 rounded-xl hover:bg-indigo-100 transition-colors shadow-sm flex items-center gap-2"
          >
            Tất cả dịch vụ
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center p-12">
          <div className="w-10 h-10 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin"></div>
        </div>
      ) : filteredLabTests.length === 0 ? (
        <div className="text-center p-16 bg-white rounded-[32px] border border-slate-200 shadow-ambient flex flex-col items-center justify-center gap-4">
          <div className="w-20 h-20 rounded-full bg-slate-50 flex items-center justify-center text-slate-300">
             <Activity size={40} />
          </div>
          <p className="text-slate-500 font-bold text-base">
            {recordIdParam 
              ? `Không tìm thấy xét nghiệm hay chỉ định nào cho hồ sơ y tế ${recordIdParam}.`
              : 'Bạn chưa có chỉ định xét nghiệm hay dịch vụ y tế nào.'}
          </p>
          {recordIdParam && (
            <button 
              onClick={handleClearFilter}
              className="text-sm font-black text-indigo-600 hover:text-indigo-700 underline underline-offset-4"
            >
              Xem tất cả kết quả
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {filteredLabTests.map((lab) => (
            <div 
              key={lab.recordId}
              className={`bg-white rounded-[32px] border transition-all overflow-hidden ${
                recordIdParam 
                  ? 'border-indigo-400 ring-4 ring-indigo-50 shadow-lg' 
                  : 'border-slate-200 shadow-ambient hover:shadow-lg hover:border-slate-300'
              }`}
            >
              {/* Header card info */}
              <div className="bg-gradient-to-r from-slate-50 to-white p-6 border-b border-slate-100 flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-100 flex items-center justify-center text-indigo-600 shrink-0 shadow-inner">
                    <Activity size={24} strokeWidth={2.5} />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 text-base">Hồ Sơ Cận Lâm Sàng {lab.recordId}</h3>
                    <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mt-1">Ngày YC: {lab.date}</p>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-[10px] text-slate-400 font-black block uppercase tracking-wider">Bác sĩ chỉ định</span>
                  <span className="text-sm font-black text-indigo-700">BS. {lab.doctor}</span>
                </div>
              </div>

              {/* Main Content info */}
              <div className="p-8 space-y-8">
                <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100">
                  <p className="text-[10px] font-black text-indigo-700 uppercase tracking-widest mb-2 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span> Chẩn đoán lâm sàng
                  </p>
                  <p className="text-sm font-semibold text-slate-700 leading-relaxed">{lab.diagnosis}</p>
                </div>

                <div className="space-y-6">
                  {lab.requests.map((req: any) => (
                    <div 
                      key={req.requestId}
                      className="bg-white rounded-[24px] border border-slate-200 p-6 shadow-sm space-y-5 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 pb-4">
                        <div className="flex items-center gap-3">
                           <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${req.type === 'lab' ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600'}`}>
                              {req.type === 'lab' ? <Activity size={20} /> : <FileText size={20} />}
                           </div>
                           <div>
                             <h4 className="font-bold text-slate-900 text-base">{req.testName}</h4>
                             <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                               {req.type === 'lab' ? 'Xét nghiệm phân tích' : 'Chẩn đoán hình ảnh / Thủ thuật'}
                             </p>
                           </div>
                        </div>
                        <div className="flex items-center gap-3 w-full sm:w-auto">
                          {getStatusBadge(req.status)}
                          {req.status === 'COMPLETED' && (
                            <button 
                              onClick={() => handleDownloadPdf(req.requestId, req.type, req.testName)}
                              className="px-4 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white rounded-xl font-bold text-xs transition-colors flex items-center gap-2 shadow-sm"
                            >
                              <DownloadCloud size={16} /> Tải PDF
                            </button>
                          )}
                        </div>
                      </div>

                      {req.results && req.results.length > 0 ? (
                        req.type === 'service' ? (
                          <div className="bg-slate-50/80 rounded-2xl p-5 border border-slate-100">
                            <span className="block text-[10px] font-black text-emerald-700 uppercase tracking-widest mb-2">Kết luận chẩn đoán</span>
                            <p className="text-sm font-semibold text-slate-800 whitespace-pre-line leading-relaxed">
                              {req.results[0].result}
                            </p>
                          </div>
                        ) : (
                          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                            <table className="w-full text-left">
                              <thead className="bg-slate-50 border-b border-slate-200">
                                <tr>
                                  <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Chỉ số xét nghiệm</th>
                                  <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Kết quả</th>
                                  <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">CSBT</th>
                                  <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Đánh giá</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 bg-white">
                                {req.results.map((r: any, i: number) => (
                                  <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                                    <td className="py-4 px-4 text-sm font-bold text-slate-800">{r.indicator}</td>
                                    <td className={`py-4 px-4 text-sm font-black ${r.status === 'BẤT THƯỜNG' ? 'text-rose-600' : 'text-slate-800'}`}>{r.result}</td>
                                    <td className="py-4 px-4 text-xs text-slate-500 font-semibold">{r.range}</td>
                                    <td className="py-4 px-4 text-right">
                                      <span className={`inline-flex px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                                        r.status === 'BẤT THƯỜNG' ? 'bg-rose-50 text-rose-600 border-rose-100' : 'bg-emerald-50 text-emerald-600 border-emerald-100'
                                      }`}>
                                        {r.status}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )
                      ) : (
                        <div className="flex items-center gap-3 p-4 bg-orange-50/50 border border-orange-100 rounded-2xl">
                           <div className="w-2 h-2 rounded-full bg-orange-400 animate-pulse"></div>
                           <p className="text-xs text-orange-700 font-semibold">
                             {req.status === 'SAMPLE_COLLECTED' || req.status === 'PROCESSING'
                               ? (req.type === 'service' ? 'Đang thực hiện dịch vụ kỹ thuật. Đang chờ cập nhật kết quả.' : 'Mẫu đã được thu thập. Đang chờ phòng xét nghiệm phân tích và trả kết quả.')
                               : (req.type === 'service' ? 'Đang chờ phòng kỹ thuật thực hiện và cập nhật kết quả.' : 'Đang chờ phòng xét nghiệm lấy mẫu và phân tích.')
                             }
                           </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyLabTestsPage;
