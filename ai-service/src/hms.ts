import { z } from "zod";

const day = z.union([z.iso.date(), z.enum(["TODAY", "TOMORROW", "DAY_AFTER_TOMORROW"])]);
const name = z.string().trim().min(1).max(150).regex(/[\p{L}\p{N}]/u);
const specialtyName = z.string().trim().min(1).max(200);
const shift = z.enum(["MORNING", "AFTERNOON"]);

export const filtersSchema = z.strictObject({
  startDate: day.describe("Ngày khám đầu tiên theo yêu cầu của bệnh nhân"),
  endDate: day.nullish().describe("Chỉ điền khi tìm theo khoảng ngày"),
  specialty: specialtyName.nullish().describe("Tên chuyên khoa, ví dụ Da liễu"),
  doctor: name.nullish().describe("Tên bác sĩ, bỏ danh xưng"),
  branch: name.nullish().describe("Tên cơ sở theo lời bệnh nhân, giữ cả phần chưa rõ"),
  shift: shift.nullish(),
});

export const filterStateSchema = filtersSchema.partial().extend({ specialtyId: z.int().positive().optional() });

export type Filters = z.infer<typeof filterStateSchema>;

const specialtyChoice = z.object({ specialtyId: z.int().positive(), specialtyName });

const schedule = z.object({
  doctorScheduleId: z.number().int().positive(),
  doctorName: z.string(),
  specialtyName: z.string().nullable(),
  branchName: z.string().nullable(),
  roomCode: z.string().nullable(),
  scheduleDate: z.iso.date(),
  shift,
  shiftStartTime: z.string(),
  shiftEndTime: z.string(),
  availableSlots: z.number().int().positive(),
});

const context = z.object({
  today: z.iso.date(),
  timezone: z.string(),
  bookingTimezone: z.string().optional(),
});
const result = z.object({
  status: z.enum(["FOUND", "EMPTY", "AMBIGUOUS_BRANCH", "UNKNOWN_BRANCH"]),
  branches: z.array(z.string()),
  schedules: z.array(schedule).max(5),
});

const draft = z.object({
  patientId: z.int().positive(), patientName: z.string(),
  feeName: z.string(), feePrice: z.number(),
  suggestedSymptoms: z.string().optional(),
  initialSymptoms: z.string().optional(), visitReason: z.string().optional(),
  confirmationCode: z.string().regex(/^\d{6}$/).optional(),
});

const appointment = z.object({
  appointmentId: z.int().positive(), appointmentCode: z.string(), queueNum: z.int().positive().nullable(),
  doctorScheduleId: z.int().positive(), doctorName: z.string(), scheduleDate: z.iso.date(),
  shift, roomCode: z.string().nullable(), appointmentTime: z.string(),
  status: z.enum(["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "COMPLETED", "CANCELLED", "PAYMENT_EXPIRED"]),
  paymentStatus: z.enum(["UNPAID", "PARTIAL", "PAID"]),
  expectedPaymentAmount: z.number(), paymentExpiresAt: z.string().nullable(),
  paymentExpiresAtIso: z.iso.datetime({ offset: true }).nullish(),
  paymentAccountNumber: z.string().regex(/^\d+$/).nullish(),
});

export const searchStatus = z.enum([...result.shape.status.options, "CLARIFY"]);

const responseSchema = result.extend({
  status: z.enum([...searchStatus.options, "ASK_SYMPTOMS", "ASK_REASON", "AWAITING_CONFIRMATION",
    "PROFILE_REQUIRED", "SCHEDULE_UNAVAILABLE", "FEE_UNAVAILABLE", "DETAILS_CHANGED", "DRAFT_CANCELLED",
    "ACTIVE_APPOINTMENT", "APPOINTMENT_CREATED", "NO_DRAFT",
    "PENDING_PAYMENT", "PAYMENT_EXPIRED", "COMPLETED", "CANCELLED"]),
  message: z.string().trim().min(1).max(8000),
  emergency: z.boolean().optional(),
  symptomGroups: z.array(z.string().min(1).max(300)).max(3).optional(),
  awaitingSymptoms: z.boolean().optional(),
  retryRecommendation: z.boolean().optional(),
  previewNote: z.string().optional(),
  draft: draft.optional(),
  appointment: appointment.optional(),
  filters: filterStateSchema.optional(),
  specialties: z.array(specialtyChoice).optional(),
});

const sessionStatus = z.enum(["SEARCHING", "COLLECTING_INFO", "AWAITING_CONFIRMATION",
  "PENDING_PAYMENT", "PAYMENT_EXPIRED", "COMPLETED", "CANCELLED"]);
const turn = z.object({
  sessionStatus: sessionStatus.optional(),
  active: z.boolean().optional(),
  conversationId: z.uuid(),
  messageId: z.uuid(),
  version: z.int().positive(),
  message: z.string(),
  response: responseSchema,
});
const session = z.object({
  conversationId: z.uuid(),
  version: z.int().nonnegative(),
  status: sessionStatus,
  active: z.boolean(),
  turns: z.array(turn).max(5),
  current: responseSchema.nullable(),
  hasMore: z.boolean(),
});
const history = z.object({
  sessions: z.array(session.pick({ conversationId: true, status: true, active: true })
    .extend({ createdAt: z.string(), updatedAt: z.string() })),
  hasMore: z.boolean(),
});

export type Session = z.infer<typeof session>;

export type ReplacedSession = Pick<Session, "conversationId" | "version"> | null;
export type Turn = z.infer<typeof turn>;
export type ChatResponse = z.infer<typeof responseSchema>;
export type SearchResult = z.infer<typeof result>;

export class HmsError extends Error {
  constructor(readonly status: number) {
    super("HMS request failed");
  }
}

export function hmsClient(baseUrl: string, authorization: string, signal: AbortSignal) {
  async function request(path: string, body?: object) {
    const url = new URL("/api/booking-assistant/" + path, baseUrl);
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: { authorization, accept: "application/json", "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new HmsError(response.status);
    }
    return response.json();
  }

  return {
    async context() {
      return context.parse(await request("context"));
    },
    async session(id: string, resume = true, beforeVersion?: number) {
      const params = new URLSearchParams({ resume: resume ? "1" : "0" });
      if (beforeVersion !== undefined) params.set("beforeVersion", String(beforeVersion));
      return session.parse(await request("sessions/" + id + "?" + params));
    },
    async active(resume = true) {
      const data = await request("sessions/active?resume=" + (resume ? "1" : "0"));
      return z.object({ session: session.nullable() }).parse(data).session;
    },
    async start(requestId: string) {
      return session.parse(await request("sessions", { requestId }));
    },
    async close(id: string, expectedVersion: number) {
      return session.parse(await request("sessions/" + id + "/close", { expectedVersion }));
    },
    async history(page: number) {
      return history.parse(await request("sessions?page=" + page));
    },
    async findTurn(messageId: string) {
      const data = await request("turns/" + messageId);
      return z.object({ turn: turn.nullable() }).parse(data).turn;
    },
    async booking(conversationId: string, input: {
      messageId: string; message: string; expectedVersion: number;
      action: "SELECT" | "REPLY" | "CONFIRM" | "RETRY" | "CLOSE"; selection?: number;
      useReportedSymptoms?: boolean;
    }) {
      return turn.parse(await request("sessions/" + conversationId + "/booking", input));
    },
    async append(input: Omit<Turn, "version" | "conversationId"> & {
      conversationId?: string; expectedVersion: number; replaces?: ReplacedSession;
    }) {
      return turn.parse(await request("turns", input));
    },
    async specialties() {
      return z.array(specialtyChoice).parse(await request("specialties"));
    },
    async search(filters: Filters & { startDate: string }) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value != null) params.set(key, String(value));
      }
      return result.parse(await request("schedules?" + params));
    },
  };
}

export type HmsClient = ReturnType<typeof hmsClient>;
