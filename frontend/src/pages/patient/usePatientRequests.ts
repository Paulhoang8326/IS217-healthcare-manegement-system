import { useEffect, useReducer, useRef, useState } from 'react';
import { getMedicalRecords } from '../../services/medicalRecordService';
import { getLabTestRequestsByMedicalRecordId } from '../../services/labService';
import { getMedicalServiceRequests } from '../../services/medicalServiceService';

interface Visit {
  medicalRecordId: number;
  appointmentDate: string | null;
  doctorName: string | null;
  initialDiagnosis: string | null;
  status: 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'LOCKED';
}

interface Order {
  status: 'NOT_COLLECTED' | 'SAMPLE_COLLECTED' | 'RESULT_AVAILABLE' | 'PENDING' | 'PROCESSING' | 'COMPLETED';
  paymentStatus: 'PAID' | 'UNPAID' | 'PARTIAL';
}

interface LabOrder extends Order {
  labTestRequestId: number;
  items: { labTestName: string }[];
}

interface ServiceOrder extends Order {
  medServiceRequestId: number;
  items: { medicalServiceName: string }[];
  serviceName?: string;
}

export interface PatientRequest extends Order {
  type: 'lab' | 'service';
  requestId: number;
  testName: string;
}

interface VisitRequests extends Visit {
  requests: PatientRequest[];
  failed: boolean;
}

async function loadLabs(id: number): Promise<PatientRequest[]> {
  const labs: LabOrder[] = await getLabTestRequestsByMedicalRecordId(id);
  return labs.map(lab => ({
    type: 'lab',
    requestId: lab.labTestRequestId,
    testName: lab.items?.map(item => item.labTestName).filter(Boolean).join(', ') || 'Dịch vụ xét nghiệm',
    status: lab.status,
    paymentStatus: lab.paymentStatus,
  }));
}

async function loadServices(medRecordId: number): Promise<PatientRequest[]> {
  const services: ServiceOrder[] = [];
  let page = 0;
  let totalPages: number;
  do {
    const response = await getMedicalServiceRequests({ medRecordId, sort: 'medServiceRequestId,asc' }, page, 50);
    services.push(...(Array.isArray(response) ? response : response.content));
    totalPages = response.totalPages ?? 1;
    page++;
  } while (page < totalPages);

  return services.map(service => ({
    type: 'service',
    requestId: service.medServiceRequestId,
    testName: service.items?.map(item => item.medicalServiceName).filter(Boolean).join(', ') || service.serviceName || 'Dịch vụ kỹ thuật',
    status: service.status,
    paymentStatus: service.paymentStatus,
  }));
}

async function loadVisit(visit: Visit, previous?: VisitRequests): Promise<VisitRequests> {
  const closed = visit.status === 'COMPLETED' || visit.status === 'LOCKED';
  if (closed && previous?.status === visit.status && !previous.failed) return { ...previous, ...visit };

  const [labs, services] = await Promise.allSettled([
    loadLabs(visit.medicalRecordId),
    loadServices(visit.medicalRecordId),
  ]);
  return {
    ...visit,
    failed: labs.status === 'rejected' || services.status === 'rejected',
    requests: [
      ...(labs.status === 'fulfilled' ? labs.value : previous?.requests.filter(req => req.type === 'lab') ?? []),
      ...(services.status === 'fulfilled' ? services.value : previous?.requests.filter(req => req.type === 'service') ?? []),
    ],
  };
}

export function usePatientRequests(recordId: string | null) {
  const [page, setPage] = useState<{ recordId: string | null; visits: VisitRequests[]; failed: boolean }>();
  const previous = useRef(new Map<number, VisitRequests>());
  const [revision, refresh] = useReducer(n => n + 1, 0);
  const [resultRevision, refreshResults] = useReducer(n => n + 1, 0);

  useEffect(() => {
    if (document.hidden) return;
    let disposed = false;
    let timer: number;

    async function load() {
      try {
        // Only use IDs returned by the patient-scoped list, including visits still in progress.
        const records: Visit[] = await getMedicalRecords();
        const selected = records.filter(visit => !recordId || String(visit.medicalRecordId) === recordId);
        const next: VisitRequests[] = [];
        for (let i = 0; i < selected.length; i += 3) {
          if (disposed) return;
          const batch = selected.slice(i, i + 3);
          next.push(...await Promise.all(batch.map(visit => loadVisit(visit, previous.current.get(visit.medicalRecordId)))));
        }
        if (disposed) return;
        previous.current = new Map(next.map(visit => [visit.medicalRecordId, visit]));
        setPage({
          recordId,
          visits: next.filter(visit => visit.requests.length > 0),
          failed: next.some(visit => visit.failed),
        });
      } catch {
        if (!disposed) {
          setPage(last => ({ recordId, visits: last?.recordId === recordId ? last.visits : [], failed: true }));
        }
      } finally {
        if (!disposed) timer = window.setTimeout(load, 15_000);
      }
    }

    void load();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [recordId, revision]);

  useEffect(() => {
    function onUpdate(event: Event) {
      const type = (event as CustomEvent).detail?.type;
      if (type === 'RESULT_UPDATE') refreshResults();
      if (['LAB_TEST_UPDATE', 'SERVICE_UPDATE', 'RESULT_UPDATE', 'MEDICAL_RECORD_UPDATE', 'PAYMENT_UPDATE'].includes(type)) {
        refresh();
      }
    }
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('ws-update', onUpdate);
    window.addEventListener('online', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('ws-update', onUpdate);
      window.removeEventListener('online', refresh);
    };
  }, []);

  const current = page?.recordId === recordId ? page : undefined;
  return { visits: current?.visits ?? [], loading: !current, failed: current?.failed, refresh, resultRevision };
}
