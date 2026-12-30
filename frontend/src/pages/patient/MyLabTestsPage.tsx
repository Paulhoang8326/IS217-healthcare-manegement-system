import React, { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getLabTestResultByRequestId } from '../../services/labService';
import { getMedicalServiceResultByRequestId } from '../../services/medicalServiceService';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { DownloadCloud, Activity, FileText, Check, ChevronDown, ClipboardList } from 'lucide-react';
import { usePatientRequests, type PatientRequest } from './usePatientRequests';

function hasResult(req: PatientRequest) {
  return req.status === 'RESULT_AVAILABLE' || req.status === 'COMPLETED';
}

function requestStage(req: PatientRequest) {
  const lab = req.type === 'lab';
  if (hasResult(req)) {
    return { label: 'Đã có kết quả', current: null, color: 'bg-emerald-100 text-emerald-700 border-emerald-200' };
  }
  if (req.status === 'SAMPLE_COLLECTED' || req.status === 'PROCESSING') {
    return {
      label: lab ? 'Đã lấy mẫu' : 'Đang thực hiện',
      current: lab ? 3 : 2,
      color: 'bg-sky-100 text-sky-700 border-sky-200',
    };
  }
  const unpaid = req.paymentStatus === 'UNPAID' || req.paymentStatus === 'PARTIAL';
  return {
    label: unpaid ? 'Chờ thanh toán' : lab ? 'Chờ lấy mẫu' : 'Chờ thực hiện',
    current: unpaid ? 1 : 2,
    color: 'bg-orange-100 text-orange-700 border-orange-200',
  };
}

function RequestProgress({ req, current }: { req: PatientRequest; current: number }) {
  const steps = ['Chỉ định', 'Thanh toán', req.type === 'lab' ? 'Lấy mẫu' : 'Thực hiện', 'Trả kết quả'];

  return (
    <ol aria-label={`Tiến độ ${req.testName}`} className="grid grid-cols-4 text-center text-[11px] sm:text-xs font-semibold">
      {steps.map((name, index) => (
        <li key={name} aria-current={index === current ? 'step' : undefined}
          className={`relative flex flex-col items-center gap-2 ${index <= current ? 'text-sky-800' : 'text-slate-500'}`}
        >
          {index > 0 && (
            <span aria-hidden="true" className={`absolute top-3 right-1/2 w-full h-0.5 ${index <= current ? 'bg-sky-500' : 'bg-slate-200'}`} />
          )}
          <span aria-hidden="true" className={`relative z-10 grid place-items-center h-6 w-6 rounded-full border-2 ${
            index < current ? 'border-sky-600 bg-sky-600 text-white' : index === current ? 'border-sky-600 bg-white' : 'border-slate-200 bg-white'
          }`}>
            {index < current ? <Check size={14} strokeWidth={3} /> : index === current && <span className="w-2 h-2 rounded-full bg-sky-600" />}
          </span>
          <span className="px-0.5">{name}</span>
        </li>
      ))}
    </ol>
  );
}

function RequestResult({ req, revision }: { req: PatientRequest; revision: number }) {
  const { type, requestId, testName } = req;
  const [results, setResults] = useState<string[] | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let disposed = false;
    const fetchResult = type === 'lab' ? getLabTestResultByRequestId : getMedicalServiceResultByRequestId;
    fetchResult(requestId).then(data => {
      const rows = Array.isArray(data) ? data : [data];
      if (!disposed) setResults(rows.map(row => row?.conclusion || row?.resultData).filter(Boolean));
    }).catch(() => {
      if (!disposed) setResults([]);
    });
    return () => { disposed = true; };
  }, [type, requestId, retry, revision]);

  if (!results) return <p role="status" className="text-sm text-slate-500">Đang tải kết quả…</p>;
  if (!results.length) return (
    <p role="alert" className="text-sm text-amber-800">
      Chưa tải được nội dung kết quả.{' '}
      <button className="font-bold underline" onClick={() => setRetry(n => n + 1)}>Thử lại</button>
    </p>
  );
  if (type === 'service') return (
    <div className="bg-slate-50/80 rounded-2xl p-5 border border-slate-100">
      <span className="block text-[10px] font-black text-emerald-700 uppercase tracking-widest mb-2">Kết luận chẩn đoán</span>
      <p className="text-sm font-semibold text-slate-800 whitespace-pre-line leading-relaxed">{results[0]}</p>
    </div>
  );

  return (
    <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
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
          {results.map((result, index) => (
            <tr key={index} className="hover:bg-slate-50/50 transition-colors">
              <td className="py-4 px-4 text-sm font-bold text-slate-800">{testName}</td>
              <td className="py-4 px-4 text-sm font-black text-slate-800">{result}</td>
              <td className="py-4 px-4 text-xs text-slate-500 font-semibold">—</td>
              <td className="py-4 px-4 text-right">
                <span className="inline-flex px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border bg-emerald-50 text-emerald-600 border-emerald-100">
                  Đã có kết quả
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function handleDownloadPdf({ requestId: reqId, type, testName }: PatientRequest) {
  try {
    const endpoint = type === 'lab'
      ? `/api/lab-test-requests/${reqId}/download-pdf`
      : `/api/medical-service-requests/${reqId}/download-pdf`;

    // The api interceptor already unwraps response.data, so this is the Blob itself.
    const blob = await api.get<Blob, Blob>(endpoint, { responseType: 'blob' });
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
}

interface RequestRowProps {
  req: PatientRequest;
  diagnosis: string | null;
  resultRevision: number;
}

function RequestRow({ req, diagnosis, resultRevision }: RequestRowProps) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const stage = requestStage(req);
  const isLab = req.type === 'lab';

  return (
    <div>
      <h4>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(open => !open)}
          className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 aria-expanded:bg-sky-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-600 sm:px-5"
        >
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${isLab ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700'}`}>
            {isLab ? <Activity size={17} aria-hidden="true" /> : <FileText size={17} aria-hidden="true" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <span className="min-w-0 break-words text-sm font-bold text-slate-900">{req.testName}</span>
            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stage.color}`}>
              {stage.label}
            </span>
          </span>
          <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 group-aria-expanded:rotate-180 motion-safe:transition-transform" />
        </button>
      </h4>
      <div id={detailsId} hidden={!expanded}>
        {expanded && (
          <div className="space-y-4 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 break-words">
                <p className="text-xs font-semibold text-slate-600">
                  {isLab ? 'Xét nghiệm phân tích' : 'Chẩn đoán hình ảnh / Thủ thuật'}
                </p>
                {diagnosis && <p className="mt-1 text-sm text-slate-700">Chẩn đoán lâm sàng: {diagnosis}</p>}
              </div>
              {stage.current === null && (
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(req)}
                  className="flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 transition-colors hover:bg-indigo-600 hover:text-white"
                >
                  <DownloadCloud size={16} aria-hidden="true" /> Tải PDF
                </button>
              )}
            </div>
            {stage.current === null
              ? <RequestResult req={req} revision={resultRevision} />
              : <RequestProgress req={req} current={stage.current} />}
          </div>
        )}
      </div>
    </div>
  );
}

const MyLabTestsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const recordIdParam = searchParams.get('recordId');
  const { visits, loading, failed, refresh, resultRevision } = usePatientRequests(recordIdParam);
  const [expandedRecordId, setExpandedRecordId] = useState<number | null>(null);

  const handleClearFilter = () => {
    setSearchParams({});
  };

  return (
    <div className="max-w-4xl mx-auto px-2 sm:px-4 py-4 text-slate-800 animate-fade-in pb-[100px]">
      <div className="flex flex-wrap justify-between items-center mb-4 gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight">Chỉ định của bác sĩ</h2>
          <p className="text-sm text-slate-500 mt-1">Chọn hồ sơ để xem các dịch vụ và xét nghiệm được chỉ định.</p>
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

      {failed && (
        <div role="alert" className="mb-5 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
          Chưa tải được đầy đủ chỉ định.{' '}
          <button onClick={refresh} className="font-bold underline">Thử lại</button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center p-12">
          <div className="w-10 h-10 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin"></div>
        </div>
      ) : !failed && visits.length === 0 ? (
        <div className="text-center p-16 bg-white rounded-[32px] border border-slate-200 shadow-ambient flex flex-col items-center justify-center gap-4">
          <div className="w-20 h-20 rounded-full bg-slate-50 flex items-center justify-center text-slate-300">
             <Activity size={40} />
          </div>
          <p className="text-slate-500 font-bold text-base">
            {recordIdParam
              ? 'Không tìm thấy chỉ định nào cho hồ sơ này.'
              : 'Bạn chưa có chỉ định xét nghiệm hay dịch vụ y tế nào.'}
          </p>
          {recordIdParam && (
            <button
              onClick={handleClearFilter}
              className="text-sm font-black text-indigo-600 hover:text-indigo-700 underline underline-offset-4"
            >
              Xem tất cả chỉ định
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visits.map(visit => {
            const id = visit.medicalRecordId;
            const expanded = expandedRecordId === id;
            const panelId = `visit-requests-${id}`;
            const ready = visit.requests.filter(hasResult).length;
            return (
              <section key={id} className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${expanded ? 'border-indigo-300' : 'border-slate-200'}`}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    onClick={() => setExpandedRecordId(expanded ? null : id)}
                    className="group flex w-full items-center gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-50 aria-expanded:bg-indigo-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-600 sm:gap-3 sm:px-5"
                  >
                    <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 sm:grid">
                      <ClipboardList size={18} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-bold text-slate-900 sm:text-sm">
                        {visit.appointmentDate ? (
                          <time dateTime={visit.appointmentDate}>
                            Hồ sơ khám ngày {visit.appointmentDate.split('-').reverse().join('/')}
                          </time>
                        ) : 'Hồ sơ khám'}
                      </span>
                      {visit.doctorName && <span className="block break-words text-xs text-slate-600">BS. {visit.doctorName}</span>}
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:text-xs ${
                      visit.failed ? 'bg-amber-50 text-amber-800'
                        : ready === visit.requests.length ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'
                    }`}>
                      {visit.failed ? 'Chưa tải đủ' : `${ready}/${visit.requests.length} có kết quả`}
                    </span>
                    <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 group-aria-expanded:rotate-180 motion-safe:transition-transform" />
                  </button>
                </h3>
                <div id={panelId} hidden={!expanded} className="divide-y divide-slate-100 border-t border-slate-200">
                  {expanded && visit.requests.map(req => (
                    <RequestRow
                      key={`${req.type}-${req.requestId}`}
                      req={req}
                      diagnosis={visit.initialDiagnosis}
                      resultRevision={resultRevision}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyLabTestsPage;
