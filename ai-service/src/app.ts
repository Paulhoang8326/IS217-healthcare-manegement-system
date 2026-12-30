import { randomUUID } from "node:crypto";
import Fastify, { type FastifyRequest } from "fastify";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { sessionCommand } from "./choices.js";
import { emergencyGuidance, hasEmergencySignal } from "./emergency.js";
import { warmEmbedding } from "./specialty-matcher.js";
import { runTurn } from "./booking.js";
import { filtersSchema, hmsClient, HmsError, type ChatResponse, type Session, type Turn } from "./hms.js";

const id = z.uuid().toLowerCase();
const chatInput = z.strictObject({
  message: z.string().trim().min(1).max(4000),
  messageId: id.optional(),
  conversationId: id.optional(),
  expectedVersion: z.int().nonnegative().optional(),
  newSession: z.boolean().optional(),
  filters: filtersSchema.optional(),
}).refine(input => input.conversationId ? !input.filters : input.expectedVersion === undefined);

const sessionId = z.object({ conversationId: id });
const page = z.strictObject({ page: z.coerce.number().int().min(0).max(1000000).default(0) });
const earlier = z.strictObject({ beforeVersion: z.coerce.number().int().positive().optional() });

function presentSession(session: Session) {
  return {
    ...session,
    current: session.current && displayResponse(session.current),
    turns: session.turns.map(turn => ({ ...turn, response: displayResponse(turn.response) })),
  };
}

function displayResponse({ symptomGroups: _internal, awaitingSymptoms: _pending, ...response }: ChatResponse): ChatResponse {
  if (response.emergency) return emergencyGuidance();
  let choices: string[];
  if (response.status === "FOUND") {
    choices = response.schedules.map(slot => {
      const date = slot.scheduleDate.split("-").reverse().join("/");
      const time = slot.shiftStartTime + "–" + slot.shiftEndTime;
      const room = slot.roomCode ? "Phòng " + slot.roomCode : null;
      return [date, time, "BS. " + slot.doctorName, slot.specialtyName, slot.branchName, room].filter(Boolean).join(" · ");
    });
  } else if (response.status === "AMBIGUOUS_BRANCH") {
    choices = response.branches;
  } else if (response.specialties?.length && !response.message.includes("\n")) {
    choices = response.specialties.map(option => option.specialtyName);
  } else {
    return response;
  }
  const lines = choices.map((label, index) => (index + 1) + ". " + label);
  return { ...response, message: [response.message, ...lines].join("\n") };
}

function present({ conversationId, messageId, version, sessionStatus, active, response }: Turn) {
  return { conversationId, messageId, version, sessionStatus, active, ...displayResponse(response) };
}

export function createApp(model: ChatOpenAI, hmsBaseUrl: string) {
  const app = Fastify({ bodyLimit: 16384 });
  function client(request: FastifyRequest, signal: AbortSignal) {
    const authorization = request.headers.authorization;
    if (!authorization) throw new HmsError(401);
    return hmsClient(hmsBaseUrl, authorization, signal);
  }

  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    if (!request.headers.authorization) {
      return reply.code(401).type("text/plain").send("Missing Authorization Bearer token");
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HmsError) {
      if (error.status === 401 || error.status === 403) {
        const message = error.status === 401
          ? "Invalid or expired token"
          : "You do not have permission to perform this action";
        return reply.code(error.status).type("text/plain").send(message);
      }
      if (error.status === 404) return reply.code(404).send({ message: "Không tìm thấy hội thoại." });
      if (error.status === 409) {
        return reply.code(409).send({ message: "Hội thoại đã thay đổi hoặc mã tin nhắn đã dùng. Vui lòng tải lại." });
      }
    }
    if (error instanceof Error && "statusCode" in error && typeof error.statusCode === "number"
      && [400, 413, 415].includes(error.statusCode)) {
      return reply.code(error.statusCode).send({ message: "Yêu cầu không hợp lệ." });
    }
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return reply.code(timedOut ? 504 : 502).send({
      message: "Chưa thể tra cứu lịch lúc này. Bạn vui lòng thử lại.",
    });
  });

  app.get("/api/assistant/sessions/active", async request => {
    const session = await client(request, AbortSignal.timeout(5000)).active();
    if (!session || session.status === "SEARCHING") void warmEmbedding();
    return { session: session && presentSession(session) };
  });

  app.get("/api/assistant/sessions", async (request, reply) => {
    const query = page.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ message: "Trang không hợp lệ." });
    return client(request, AbortSignal.timeout(5000)).history(query.data.page);
  });

  app.post("/api/assistant/sessions", async (request, reply) => {
    const input = z.strictObject({ requestId: id.optional() }).safeParse(request.body ?? {});
    if (!input.success) return reply.code(400).send({ message: "Mã yêu cầu không hợp lệ." });
    const session = await client(request, AbortSignal.timeout(5000)).start(input.data.requestId ?? randomUUID());
    void warmEmbedding();
    return presentSession(session);
  });

  app.post("/api/assistant/sessions/:conversationId/close", async (request, reply) => {
    const params = sessionId.safeParse(request.params);
    const input = z.strictObject({ expectedVersion: z.int().nonnegative() }).safeParse(request.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: "Yêu cầu đóng phiên không hợp lệ." });
    const session = await client(request, AbortSignal.timeout(5000))
      .close(params.data.conversationId, input.data.expectedVersion);
    return presentSession(session);
  });

  app.get("/api/assistant/sessions/:conversationId", async (request, reply) => {
    const params = sessionId.safeParse(request.params);
    const query = earlier.safeParse(request.query);
    if (!params.success || !query.success) return reply.code(400).send({ message: "Yêu cầu xem hội thoại không hợp lệ." });
    const session = await client(request, AbortSignal.timeout(5000))
      .session(params.data.conversationId, true, query.data.beforeVersion);
    return presentSession(session);
  });

  app.post("/api/assistant/chat", async (request, reply) => {
    const input = chatInput.safeParse(request.body);
    if (!input.success) {
      return reply.code(400).send({ message: "Vui lòng kiểm tra tin nhắn và bộ lọc tìm lịch." });
    }

    const signal = AbortSignal.timeout(30000);
    const hms = client(request, signal);
    const { message, conversationId, messageId, expectedVersion } = input.data;
    const command = sessionCommand(message);
    const restart = input.data.newSession || command.restart;
    if (messageId) {
      const saved = await hms.findTurn(messageId);
      if (saved) {
        if (saved.message !== message || (conversationId && saved.conversationId !== conversationId &&
          !(saved.version === 1 && (restart || command.search)))) throw new HmsError(409);
        return present(saved);
      }
    }

    // A typed selection must use the same order the patient saw, even when availability changed.
    const previous = conversationId ? await hms.session(conversationId, false)
      : await hms.active(false);
    if (expectedVersion !== undefined && previous?.version !== expectedVersion) throw new HmsError(409);
    const urgent = hasEmergencySignal(message);
    const newSearch = command.search && previous && (!previous.active || previous.status === "PENDING_PAYMENT");
    if (previous && !previous.active && !restart && !newSearch) throw new HmsError(409);
    // An urgent message starting with "Đặt lịch mới" must not close a pending payment.
    const replace = (restart || newSearch) && !(urgent && previous?.active);
    const session = replace ? null : previous;
    const replaces = session ? undefined : previous?.active
      ? { conversationId: previous.conversationId, version: previous.version } : null;
    const history = session?.turns ?? [];
    const filters = input.data.filters ?? session?.current?.filters;
    const turn = { message, messageId: messageId ?? randomUUID(), expectedVersion: session?.version ?? 0 };
    if (urgent) {
      return present(await hms.append({
        ...turn, conversationId: session?.conversationId, replaces, response: emergencyGuidance(),
      }));
    }
    if (command.confirm && !session?.current) {
      return reply.code(409).send({ message: "Chưa có bản nháp để xác nhận. Hãy chọn ca khám trước." });
    }
    if (message.length > 2000 && !session?.current?.draft) {
      return reply.code(400).send({ message: "Tin nhắn tìm lịch tối đa 2000 ký tự." });
    }

    if (command.emptyRestart) {
      return present(await hms.append({ ...turn, replaces, response: {
        status: "CLARIFY", message: "Bạn muốn khám vào ngày nào?", branches: [], schedules: [],
      } }));
    }
    if (session) {
      const expired = session.status === "PAYMENT_EXPIRED";
      const pending = session.status === "PENDING_PAYMENT";
      const retry = (expired && command.yes) || ((expired || pending) && command.retry);
      const close = command.close || (session.current?.draft && command.intent === "CANCEL_BOOKING")
        || (!pending && command.cancelDraft) || (expired && command.no);
      if (pending || retry || close) {
        const action = close ? "CLOSE" : retry ? "RETRY" : "REPLY";
        return present(await hms.booking(session.conversationId, { ...turn, action }));
      }
    }
    try {
      return present(await runTurn(model, hms, {
        conversationId: session?.conversationId, messageId: turn.messageId, message, expectedVersion, filters, history, replaces,
      }, signal));
    } catch (error) {
      signal.throwIfAborted();
      throw error;
    }
  });
  return app;
}
