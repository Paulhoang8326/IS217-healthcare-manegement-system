import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { getAppointments } from '../services/appointmentService';
import { getAppointmentById } from '../services/scheduleService';
import { getPaymentRecords } from '../services/paymentService';
import { getPatientMe } from '../services/profileService';
import { toLocalDateString } from '../utils/date';
import { appointmentStatus, paymentDeadline, type AppointmentPayment, type Invoice } from '../utils/appointmentPaymentStatus';

type View = 'reception' | 'appointments' | 'payments';

export interface Appointment extends AppointmentPayment {
  appointmentId: number;
  appointmentCode: string;
  patientName: string;
  scheduleDate: string;
  doctorName: string;
  roomCode: string;
  appointmentTime: string;
  queueNum: number;
  feePrice: number;
  feeName: string;
  shift: string;
  queueNumber?: number;
  number?: number;
  queueNo?: number;
  sequenceNumber?: number;
  consultationFee?: { price: number };
  fee?: { price: number };
  consultationFeePrice?: number;
  price?: number;
  specialtyName?: string;
  doctorScheduleDate?: string;
  date?: string;
}

interface PaymentRecord extends Invoice {
  paymentRecordId: number;
  medicalRecordId: number | null;
  requestCode: string;
  createdAt: string;
  totalPrice: number;
  receivedAmount: number;
}

async function loadAppointments(view: View, patientId: number | undefined, signal: AbortSignal) {
  const list: Appointment[] = await getAppointments(patientId ? { patientId } : undefined, signal);
  const today = toLocalDateString();
  const appointments = view === 'reception' ? list.filter(app => app.scheduleDate === today) : list;

  // The list omits webhook flags. Check the patient's pending booking, and
  // only bookings at their deadline on the multi-patient reception board.
  const recheck = appointments.filter(app => app.status === 'PENDING' &&
    (view !== 'reception' || !(paymentDeadline(app.paymentExpiresAt) > Date.now())));
  const details = new Map<number, Appointment>();

  async function loadDetail(app: Appointment): Promise<Appointment> {
    try {
      const detail = await getAppointmentById(app.appointmentId, signal);
      if (detail?.appointmentId === app.appointmentId && detail.status) return { ...app, ...detail } as Appointment;
    } catch {
      // A single unavailable booking should not hide unrelated invoices.
    }
    return { ...app, status: 'UNAVAILABLE' };
  }

  // Limit parallel detail reads on the shared reception board.
  for (let start = 0; start < recheck.length && !signal.aborted; start += 4) {
    const batch = await Promise.all(recheck.slice(start, start + 4).map(loadDetail));
    batch.forEach(app => details.set(app.appointmentId, app));
  }
  return appointments.map(app => details.get(app.appointmentId) ?? app);
}

export function useAppointmentList(view: View) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [revision, invalidate] = useReducer(n => n + 1, 0);
  const inFlight = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    inFlight.current?.abort();
    invalidate();
  }, []);
  const patientId = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (document.hidden) return;
    const controller = new AbortController();
    inFlight.current = controller;
    const { signal } = controller;
    let timer: number;

    async function fetchList() {
      if (view !== 'reception' && !patientId.current) {
        const profile = await getPatientMe(signal);
        if (signal.aborted || !profile?.patientId) throw new Error('Missing patient profile');
        patientId.current = profile.patientId;
      }
      return loadAppointments(view, patientId.current, signal);
    }

    async function load() {
      const [list, records] = await Promise.allSettled([
        fetchList(),
        view === 'payments' ? getPaymentRecords(undefined, signal) : [],
      ]);
      if (signal.aborted) return;
      if (list.status === 'fulfilled') setAppointments(list.value);
      const hasRecords = records.status === 'fulfilled' && Array.isArray(records.value);
      if (hasRecords) setPayments(records.value);
      setFailed(list.status === 'rejected' || !hasRecords);
      setLoading(false);
      setNow(Date.now());
      timer = window.setTimeout(() => {
        if (!document.hidden) refresh();
      }, 15000);
    }

    void load();
    return () => {
      controller.abort();
      if (inFlight.current === controller) inFlight.current = null;
      window.clearTimeout(timer);
    };
  }, [view, revision, refresh]);

  useEffect(() => {
    const resume = () => {
      if (document.hidden) return;
      setNow(Date.now());
      refresh();
    };
    const onUpdate = (event: Event) => {
      const type = (event as CustomEvent).detail?.type;
      if (['APPOINTMENT_UPDATE', 'PAYMENT_UPDATE', 'QUEUE_UPDATE'].includes(type)) resume();
    };
    const offline = () => setFailed(true);
    const onVisibility = () => {
      if (document.hidden) refresh();
      else resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', resume);
    window.addEventListener('offline', offline);
    window.addEventListener('online', resume);
    window.addEventListener('ws-update', onUpdate);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', resume);
      window.removeEventListener('ws-update', onUpdate);
    };
  }, [refresh]);

  useEffect(() => {
    const next = appointments.reduce((earliest, app) => {
      const end = paymentDeadline(app.paymentExpiresAt);
      return app.status === 'PENDING' && end > now ? Math.min(earliest, end) : earliest;
    }, Infinity);
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => {
      setNow(Date.now());
      refresh();
    }, Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [appointments, now, refresh]);

  function applyAppointment(updated: Appointment) {
    if (updated?.appointmentId && updated.status) {
      setAppointments(list => list.map(app => app.appointmentId === updated.appointmentId ? updated : app));
    }
    refresh();
  }

  const resolved = appointments.map(app => {
    const status = appointmentStatus(app, now);
    return { ...app, status: failed && status === 'PENDING' ? 'UNAVAILABLE' : status };
  });
  return { appointments: resolved, payments, loading, failed, refresh, applyAppointment };
}
