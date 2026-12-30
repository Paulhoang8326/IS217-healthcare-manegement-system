import api from '../../services/api';
import type { AppointmentPayment } from '../../utils/appointmentPaymentStatus';

export const labels = {
  SEARCHING: 'Tìm lịch khám',
  COLLECTING_INFO: 'Thông tin khám',
  AWAITING_CONFIRMATION: 'Chờ xác nhận',
  PENDING_PAYMENT: 'Chờ thanh toán',
  PAYMENT_EXPIRED: 'Hết hạn giữ chỗ',
  COMPLETED: 'Đã xác nhận lịch',
  CANCELLED: 'Đã đóng',
};

type State = keyof typeof labels;
export type Answer = {
  message: string;
  status: string;
  branches: string[];
  previewNote?: string;
  retryRecommendation?: boolean;
  specialties?: { specialtyId: number; specialtyName: string }[];
  schedules: {
    doctorScheduleId: number; doctorName: string; branchName: string | null;
    specialtyName: string | null; roomCode: string | null; scheduleDate: string;
    shiftStartTime: string; shiftEndTime: string; availableSlots: number;
  }[];
  draft?: {
    patientName: string; feeName: string; feePrice: number;
    suggestedSymptoms?: string; initialSymptoms?: string; visitReason?: string; confirmationCode?: string;
  };
  appointment?: AppointmentPayment & {
    appointmentId: number; appointmentCode: string; expectedPaymentAmount: number;
    paymentExpiresAt: string | null; queueNum: number | null;
    paymentExpiresAtIso?: string | null; paymentAccountNumber?: string | null;
  };
};

type Summary = { conversationId: string; active: boolean; status: State };
type Turn = { version: number; message: string; response: Answer };
export type Session = Summary & {
  version: number; turns: Turn[]; hasMore: boolean; current: Answer | null;
};
export type HistoryPage = {
  sessions: (Summary & { updatedAt: string })[]; hasMore: boolean;
};
type Reply = Answer & {
  conversationId: string; version: number; active: boolean; sessionStatus: State;
};

function request<T>(path: string, data?: object) {
  return api.request<unknown, T>({
    baseURL: '/api/assistant', url: path, method: data ? 'POST' : 'GET', data,
    timeout: 35000,
  });
}

export const assistant = {
  active: async () => (await request<{ session: Session | null }>('sessions/active')).session,
  load: (id: string, before?: number) =>
    request<Session>('sessions/' + id + (before ? '?beforeVersion=' + before : '')),
  list: (page: number) => request<HistoryPage>('sessions?page=' + page),
  start: (requestId: string) => request<Session>('sessions', { requestId }),
  close: (session: Session) => request<Session>('sessions/' + session.conversationId + '/close',
    { expectedVersion: session.version }),
  async send(previous: Session | null, message: string, messageId: string): Promise<Session> {
    const { conversationId, version, sessionStatus, active, ...response } = await request<Reply>('chat', {
      conversationId: previous?.conversationId, expectedVersion: previous?.version, message, messageId,
    });
    const same = previous?.conversationId === conversationId;
    return {
      conversationId, version, status: sessionStatus, active, current: response,
      hasMore: same && previous.hasMore,
      turns: [...(same ? previous.turns : []), { version, message, response }],
    };
  },
};

export function mergeSession(previous: Session | null, fresh: Session | null) {
  if (!previous || !fresh || previous.conversationId !== fresh.conversationId) return fresh;
  const first = fresh.turns[0]?.version ?? 1;
  if (first > previous.version + 1) return fresh;
  return {
    ...fresh, hasMore: previous.hasMore && fresh.hasMore,
    turns: [...previous.turns.filter(t => t.version < first), ...fresh.turns],
  };
}
