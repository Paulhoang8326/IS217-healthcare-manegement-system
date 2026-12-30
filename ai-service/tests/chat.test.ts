import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Turn } from "../src/hms.js";
import { test, type TestContext } from "node:test";
import { ChatOpenAI } from "@langchain/openai";
import Fastify from "fastify";
import { createApp } from "../src/app.js";
import { specialtyMatcher } from "../src/specialty-matcher.js";
import { choiceNumber } from "../src/choices.js";

const filters = { startDate: "TOMORROW", specialty: "Da liễu", shift: "AFTERNOON" };
const slot: Turn["response"]["schedules"][number] = {
  doctorScheduleId: 12,
  doctorName: "Nguyễn Minh Đức",
  specialtyName: "Da liễu",
  branchName: "Cơ sở 1",
  roomCode: "P01",
  scheduleDate: "2026-11-18",
  shift: "AFTERNOON",
  shiftStartTime: "13:00",
  shiftEndTime: "17:00",
  availableSlots: 2,
};
const found = { status: "FOUND", branches: [], schedules: [slot] };
const empty = { status: "EMPTY", branches: [], schedules: [] };
const offeredSpecialties = [
  { specialtyId: 4, specialtyName: "Da liễu" },
  { specialtyId: 7, specialtyName: "Tiêu hóa" },
];

function call(args: object, name = "search_available_schedules") {
  return {
    role: "assistant",
    content: null,
    tool_calls: [{ type: "function", id: "call_1", function: { name, arguments: JSON.stringify(args) } }],
  };
}

async function fixture(t: TestContext, responses: object[], searches: object[] = [], bookingTimezone?: string) {
  const gateway = Fastify();
  const calls: string[] = [];
  const queries: unknown[] = [];
  let today = "2026-11-17";
  let catalog = offeredSpecialties;
  gateway.get("/api/booking-assistant/specialties", request => {
    assert.equal(request.headers.authorization, "Bearer patient-test");
    return catalog;
  });
  gateway.post("/v1/chat/completions", (request) => {
    const content = JSON.stringify(request.body);
    calls.push(content);
    assert.equal(request.headers.authorization, "Bearer gateway-test");
    assert.ok(!content.includes("patient-test"));
    const message = responses.shift();
    assert.ok(message);
    return {
      id: "chat-test", object: "chat.completion", created: 1, model: "test",
      choices: [{ index: 0, message, finish_reason: "tool_calls" in message ? "tool_calls" : "stop" }],
    };
  });
  gateway.get("/api/booking-assistant/context", (request, reply) => {
    if (request.headers.authorization !== "Bearer patient-test") return reply.code(401).send();
    return { today, timezone: "UTC", bookingTimezone };
  });
  gateway.get("/api/booking-assistant/schedules", (request) => {
    assert.equal(request.headers.authorization, "Bearer patient-test");
    queries.push({ ...(request.query as object) });
    const result = searches.shift();
    assert.ok(result);
    return result;
  });
  const turns: Turn[] = [];
  gateway.get<{ Params: { id: string } }>("/api/booking-assistant/turns/:id", request => {
    assert.equal(request.headers.authorization, "Bearer patient-test");
    return { turn: turns.find(turn => turn.messageId === request.params.id) ?? null };
  });
  function view(id?: string) {
    const history = turns.filter(turn => turn.conversationId === id);
    const last = history.at(-1);
    if (!last) return null;
    const status = last.sessionStatus ?? (last.response.status === "APPOINTMENT_CREATED"
      ? "PENDING_PAYMENT" : "SEARCHING");
    return {
      conversationId: id, version: history.length, turns: history.slice(-5), current: last.response,
      active: !["COMPLETED", "CANCELLED"].includes(status), status, hasMore: history.length > 5,
    };
  }
  gateway.get("/api/booking-assistant/sessions/active", (request, reply) => {
    if (request.headers.authorization !== "Bearer patient-test") return reply.code(401).send();
    const session = view(turns.at(-1)?.conversationId);
    return { session: session?.active ? session : null };
  });
  gateway.get<{ Params: { id: string } }>("/api/booking-assistant/sessions/:id", (request, reply) => {
    assert.equal(request.headers.authorization, "Bearer patient-test");
    return view(request.params.id) ?? reply.code(404).send();
  });
  gateway.post<{ Body: Turn & { expectedVersion: number } }>("/api/booking-assistant/turns", (request, reply) => {
    assert.equal(request.headers.authorization, "Bearer patient-test");
    const { conversationId = randomUUID(), messageId, expectedVersion, message, response } = request.body;
    const version = turns.filter(turn => turn.conversationId === conversationId).length;
    if (expectedVersion !== version) return reply.code(409).send();
    const saved = { conversationId, messageId, version: version + 1, message, response };
    turns.push(saved);
    return saved;
  });
  const bookingCalls: { action: string; selection?: number; expectedVersion: number }[] = [];
  const bookingResponses: Turn["response"][] = [];
  gateway.post<{ Params: { id: string }; Body: {
    action: string; message: string; messageId: string; selection?: number; expectedVersion: number;
  } }>("/api/booking-assistant/sessions/:id/booking", request => {
    assert.equal(request.headers.authorization, "Bearer patient-test");
    bookingCalls.push(request.body);
    const { expectedVersion, message, messageId } = request.body;
    const response = bookingResponses.shift();
    assert.ok(response);
    const saved = { conversationId: request.params.id, version: expectedVersion + 1, message, messageId, response };
    turns.push(saved);
    return saved;
  });
  const url = await gateway.listen({ port: 0, host: "127.0.0.1" });
  const model = new ChatOpenAI({
    model: "test", apiKey: "gateway-test", configuration: { baseURL: url + "/v1" }, maxRetries: 0,
  });
  const app = createApp(model, url);
  t.after(async () => {
    await app.close();
    await gateway.close();
  });
  return {
    calls,
    queries,
    turns,
    bookingCalls,
    bookingResponses,
    setToday: (date: string) => { today = date; },
    setSpecialties: (choices: typeof offeredSpecialties) => { catalog = choices; },
    send: (payload: object) => app.inject({
      method: "POST", url: "/api/assistant/chat", headers: { authorization: "Bearer patient-test" }, payload,
    }),
    reload: (id: string) => app.inject({
      method: "GET", url: "/api/assistant/sessions/" + id, headers: { authorization: "Bearer patient-test" },
    }),
    chat: (message: string, previous?: object, authorization = "Bearer patient-test") =>
      app.inject({
        method: "POST", url: "/api/assistant/chat", headers: { authorization },
        payload: { message, filters: previous },
      }),
  };
}

test("Mai then Mốt searches the next date without selecting a schedule or a specialty", async t => {
  const { send, calls, queries, bookingCalls, bookingResponses, setToday } = await fixture(t, [], [
    { ...found, schedules: [{ ...slot, scheduleDate: "2027-01-01" }] },
    { ...found, schedules: [{ ...slot, scheduleDate: "2027-01-02" }] },
  ], "Asia/Ho_Chi_Minh");
  setToday("2026-12-31");
  const { conversationId } = (await send({ message: "Chọn chuyên khoa" })).json();
  const menu = (await send({ message: "MỐT!", conversationId })).json();
  assert.deepEqual(menu.specialties, offeredSpecialties);
  assert.equal(menu.filters.startDate, "2027-01-02");
  assert.equal(queries.length, 0);
  const criteria = { specialty: "Da liễu", branch: "Cơ sở 1", shift: "AFTERNOON" };
  const first = (await send({ message: "Mai", newSession: true, filters: {
    ...criteria, startDate: "TODAY", endDate: "2027-01-10",
  } })).json();
  assert.equal(first.status, "FOUND");
  const next = (await send({ message: "Mốt".normalize("NFD"), conversationId: first.conversationId })).json();
  assert.equal(next.status, "FOUND");
  assert.equal(next.schedules[0].scheduleDate, "2027-01-02");
  assert.deepEqual(queries, [
    { ...criteria, startDate: "2027-01-01" },
    { ...criteria, startDate: "2027-01-02" },
  ]);
  const ambiguous = (await send({ message: "mot", conversationId: first.conversationId })).json();
  assert.match(ambiguous.message, /ngày mốt hay chọn ca số 1/);
  assert.equal(bookingCalls.length, 0);
  bookingResponses.push({ ...preview, status: "ASK_SYMPTOMS", draft: patient });
  await send({ message: "Một", conversationId: first.conversationId });
  assert.equal(bookingCalls[0]?.selection, 1);
  assert.deepEqual(calls, []);
});

test("preserves Vietnamese tones and distinguishes weekdays from numbered choices", () => {
  for (const kind of ["schedule", "specialty"] as const) {
    for (const text of ["Mốt", "ngày mốt", "Thứ hai", "thứ 3", "tôi đau", "đau", "sau", "tối"]) {
      assert.equal(choiceNumber(text, kind), undefined, text);
    }
    for (const text of ["1", "một", "đầu tiên", "nhất"]) assert.equal(choiceNumber(text, kind), 1);
  }
  assert.equal(choiceNumber("Đổi ca thứ hai", "schedule"), 2);
  assert.equal(choiceNumber("chon ca mot", "schedule"), 1);
  assert.equal(choiceNumber("Chọn khoa thứ hai", "specialty"), 2);
});

test("asks one focused question, then carries the full symptoms to the selected schedule", async t => {
  const choices = [{ specialtyId: 6, specialtyName: "Nội tổng quát" }];
  const symptoms = ["sưng cả hai chân 3 ngày"];
  const matched: string[][] = [];
  t.mock.method(specialtyMatcher, "match", async (groups: string[]) => {
    matched.push(groups);
    return choices;
  });
  const { send, setSpecialties, calls, queries, bookingCalls, bookingResponses, turns } = await fixture(t, [
    call({ intent: "DESCRIBE_SYMPTOMS", symptoms: ["sưng chân"], shift: "MORNING" }, "recommend_specialties"),
    call({ intent: "SUPPLEMENT_SYMPTOMS", symptoms }, "recommend_specialties"),
  ], [found], "Asia/Ho_Chi_Minh");
  setSpecialties(choices);
  const first = (await send({ message: "Chân tôi bị sưng, muốn khám buổi sáng" })).json();
  assert.match(first.message, /một chân hay cả hai chân/);
  assert.equal(first.awaitingSymptoms, undefined);
  assert.equal(first.symptomGroups, undefined);
  const { conversationId } = first;
  const next = (await send({ conversationId, message: "Cả hai chân, khoảng 3 ngày rồi" })).json();
  assert.deepEqual(matched, [symptoms]);
  assert.deepEqual(next.specialties, choices);
  assert.match(calls[1]!, /previousSymptoms.*sưng chân/);
  await send({ conversationId, message: "Có" });
  await send({ conversationId, message: "Mốt" });
  assert.deepEqual(queries, [{ startDate: "2026-11-19", shift: "MORNING", specialtyId: "6", specialty: "Nội tổng quát" }]);
  assert.deepEqual(turns.at(-1)?.response.symptomGroups, symptoms);
  bookingResponses.push({ ...preview, status: "ASK_REASON", draft: { ...patient, initialSymptoms: symptoms[0] } });
  const selected = (await send({ conversationId, message: "Chọn ca 1" })).json();
  assert.equal(selected.status, "ASK_REASON");
  assert.deepEqual(bookingCalls[0], {
    messageId: selected.messageId, action: "SELECT", selection: 1, message: "Chọn ca 1",
    expectedVersion: 4, useReportedSymptoms: true,
  });
  assert.equal(calls.length, 2);
});

test("offers the active menu after an unsuccessful clarification and keeps the correction", async t => {
  useTestEmbeddings(t);
  const { send, turns, calls } = await fixture(t, [
    call({ intent: "DESCRIBE_SYMPTOMS", symptoms: ["đau chân trái"], question: "LEG" }, "recommend_specialties"),
    call({ intent: "CORRECT_SYMPTOMS", symptoms: ["đau đầu gối phải"] }, "recommend_specialties"),
  ]);
  const first = (await send({ message: "Tôi đau chân trái" })).json();
  assert.match(first.message, /đầu gối/);
  const second = (await send({ conversationId: first.conversationId, message: "Đính chính là đau đầu gối phải" })).json();
  assert.deepEqual(second.specialties, offeredSpecialties);
  assert.deepEqual(turns.at(-1)?.response.symptomGroups, ["đau đầu gối phải"]);
  assert.equal(calls.length, 2);
});

test("retains the follow-up across a sleeping matcher without repeating the question", async t => {
  let attempts = 0;
  t.mock.method(specialtyMatcher, "match", async () => {
    if (++attempts === 1) throw new Error("Unavailable");
    return [];
  });
  const { send, calls, turns } = await fixture(t, [
    call({ intent: "DESCRIBE_SYMPTOMS", symptoms: ["chân tôi bị sưng"] }, "recommend_specialties"),
    call({ intent: "SUPPLEMENT_SYMPTOMS", symptoms: ["sưng cả hai chân 3 ngày"] }, "recommend_specialties"),
  ]);
  const first = (await send({ message: "Chân tôi bị sưng" })).json();
  assert.match(first.message, /một chân hay cả hai chân/);
  const { conversationId } = first;
  const sleeping = (await send({ conversationId, message: "Cả hai chân, ba ngày rồi" })).json();
  assert.equal(sleeping.retryRecommendation, true);
  const menu = (await send({ conversationId, message: "Thử gợi ý lại" })).json();
  assert.deepEqual(menu.specialties, offeredSpecialties);
  assert.deepEqual(turns.at(-1)?.response.symptomGroups, ["sưng cả hai chân 3 ngày"]);
  assert.equal(attempts, 2);
  assert.equal(calls.length, 2);
});

test("keeps symptoms separate from search parameters for a mixed request", async t => {
  const { send, calls, turns, queries } = await fixture(t, [
    call({ intent: "SELECT_DOCTOR", doctor: "Nam", symptoms: ["đau bụng từ hôm qua"], startDate: "TODAY" }),
    call({ intent: "UPDATE_FILTERS", shift: "AFTERNOON" }),
    call({ intent: "SELECT_SPECIALTY", specialty: "Mắt" }),
  ], [found, found, found]);
  const first = (await send({ message: "Tôi đau bụng từ hôm qua, muốn gặp bác sĩ Nam hôm nay" })).json();
  await send({ conversationId: first.conversationId, message: "Đổi sang chiều" });
  assert.deepEqual(turns.at(-1)?.response.symptomGroups, ["đau bụng từ hôm qua"]);
  await send({ conversationId: first.conversationId, message: "Chuyển sang khám Mắt" });
  assert.equal(turns.at(-1)?.response.symptomGroups, undefined);
  assert.deepEqual(queries[2], { specialty: "Mắt", startDate: "2026-11-17", shift: "AFTERNOON" });
  assert.doesNotMatch(JSON.stringify(queries), /intent|đau bụng|symptoms/);
  assert.equal(calls.length, 3);
});

test("handles greeting and unrelated requests without a search", async t => {
  const { send, calls, queries } = await fixture(t, [call({ intent: "OTHER" }, "respond_to_message")]);
  assert.match((await send({ message: "Xin chào!" })).json().message, /Chào bạn/);
  assert.match((await send({ message: "Đặt vé máy bay" })).json().message, /tìm ca khám/);
  assert.equal(calls.length, 1);
  assert.deepEqual(queries, []);
});

test("uses the booking calendar for the prompt, query and saved dates across New Year", async t => {
  const { chat, calls, queries, setToday } = await fixture(t,
    [call({ ...filters, endDate: "DAY_AFTER_TOMORROW" })], [{ ...found, schedules: [{ ...slot, scheduleDate: "2027-01-01" }] }], "Asia/Ho_Chi_Minh");
  setToday("2026-12-31");
  const result = await chat("Tìm ca da liễu chiều mai đến ngày mốt");
  assert.equal(result.statusCode, 200);
  assert.match(calls[0]!, /2026-12-31 \(Asia\/Ho_Chi_Minh\)/);
  const expected = { ...filters, startDate: "2027-01-01", endDate: "2027-01-02" };
  assert.deepEqual(queries, [expected]);
  assert.deepEqual(result.json().filters, expected);
});

test("maps only validated filters and HMS cards, keeping the patient token out of the model", async (t) => {
  const { chat, queries, calls } = await fixture(t, [call({ ...filters, branch: null })], [
    { ...found, schedules: [{ ...slot, note: "internal" }] },
  ]);
  const response = await chat("Tìm ca da liễu chiều mai");
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json().schedules, [slot]);
  assert.deepEqual(queries, [filters]);
  assert.match(calls[0]!, /2026-11-17/);
  assert.match(calls[0]!, /search_available_schedules/);
});

test("ambiguous branch pauses for selection and carries the previous filters", async (t) => {
  const choices = ["Cơ sở 1", "Cơ sở 2"];
  const { chat, calls } = await fixture(t, [
    call({ ...filters, branch: "Cơ sở" }), call({ ...filters, branch: choices[0] }),
  ], [{ status: "AMBIGUOUS_BRANCH", schedules: [], branches: choices }, found]);
  const first = (await chat("Tìm lịch khám tại cơ sở")).json();
  assert.deepEqual(first.branches, choices);
  assert.deepEqual(first.schedules, []);
  assert.equal(calls.length, 1);
  const second = await chat("Cơ sở 1", first.filters);
  assert.match(calls[1]!, /Da liễu/);
  assert.deepEqual(second.json().schedules, [slot]);
});

test("empty result goes back to the model for an allowed alternative", async (t) => {
  const { chat, queries, calls } = await fixture(t, [
    call({ ...filters, branch: "Cơ sở 2" }), call(filters),
  ], [empty, found]);
  const response = await chat("Tìm da liễu chiều mai ở cơ sở 2, hết thì tìm cơ sở khác");
  assert.match(calls[1]!, /EMPTY/);
  assert.equal(queries.length, 2);
  assert.deepEqual(queries[1], filters);
  assert.deepEqual(response.json().schedules, [slot]);
});

test("missing search details trigger a question", async (t) => {
  const { chat, queries } = await fixture(t, [{ role: "assistant", content: "Bạn muốn khám ngày nào?" }]);
  const response = await chat("Tìm lịch Da liễu");
  assert.equal(response.json().status, "CLARIFY");
  assert.equal(queries.length, 0);
});

test("rejects missing or expired tokens and invalid input before the model", async (t) => {
  const { chat, calls } = await fixture(t, []);
  assert.equal((await chat("Tìm lịch", undefined, "")).statusCode, 401);
  assert.equal((await chat("Tìm lịch", undefined, "Bearer expired")).statusCode, 401);
  assert.equal((await chat("   ")).statusCode, 400);
  assert.equal(calls.length, 0);
});

test("blocks other tools and malformed arguments before any schedule query", async (t) => {
  const { chat, queries } = await fixture(t, [
    call(filters, "create_appointment"), call({ ...filters, patientId: 5 }),
  ]);
  for (let i = 0; i < 2; i++) {
    assert.equal((await chat("Tìm lịch")).statusCode, 502);
  }
  assert.equal(queries.length, 0);
});

test("stops after three searches even if the model keeps requesting tools", async (t) => {
  const { chat, queries, calls } = await fixture(t, [
    call({ ...filters, branch: "Cơ sở 1" }),
    call({ ...filters, branch: "Cơ sở 2" }),
    call(filters),
  ], [empty, empty, empty]);
  const response = await chat("Thử cơ sở 1, rồi 2, rồi cơ sở khác nếu hết lịch");
  assert.equal(response.json().status, "EMPTY");
  assert.equal(queries.length, 3);
  assert.equal(calls.length, 3);
});

test("asks for the specialty when a model tries to search with only a date", async (t) => {
  const { chat, queries } = await fixture(t, [call({ startDate: "TODAY" })]);
  const response = await chat("Tôi muốn đặt lịch khám hôm nay");
  assert.equal(response.json().status, "CLARIFY");
  assert.match(response.json().message, /chuyên khoa/);
  assert.equal(queries.length, 0);
});

test("reloads the last messages, freezes relative dates and merges a shift-only follow-up", async t => {
  const { send, reload, queries, calls, setToday } = await fixture(t, [
    call({ ...filters, shift: "MORNING", branch: "Cơ sở 1" }), call({ shift: "AFTERNOON" }),
  ], [found, found]);
  const first = (await send({ message: "Tìm Da liễu sáng mai ở cơ sở 1" })).json();
  assert.equal(first.version, 1);
  assert.equal(first.filters.startDate, "2026-11-18");
  const { conversationId } = first;
  setToday("2026-11-18");
  const next = await send({ message: "Còn buổi chiều?", conversationId, expectedVersion: 1 });
  assert.equal(next.statusCode, 200);
  assert.deepEqual(queries[1], { ...filters, startDate: "2026-11-18", branch: "Cơ sở 1" });
  assert.match(calls[1]!, /sáng mai ở cơ sở 1/);
  assert.ok(!calls[1]!.includes(conversationId));
  assert.ok(!calls[1]!.includes(slot.doctorName));
  const history = await reload(conversationId);
  assert.match(history.headers["cache-control"] as string, /no-store/);
  assert.equal(history.json().version, 2);
  assert.deepEqual(history.json().turns[1].response.schedules, [slot]);
});

test("uses prior clarification and ordered branch choices, and supports removing a filter", async t => {
  const { send, calls, queries } = await fixture(t, [
    { role: "assistant", content: "Bạn muốn khám ngày nào?" },
    call({ ...filters, branch: "Trung Tâm" }), call({ branch: "Trung Tâm B" }), call({ branch: null }),
  ], [{ status: "AMBIGUOUS_BRANCH", schedules: [], branches: ["Trung Tâm A", "Trung Tâm B"] }, found, found]);
  const { conversationId } = (await send({ message: "Khám da liễu ở Trung Tâm" })).json();
  await send({ conversationId, message: "Chiều mai" });
  await send({ conversationId, message: "Cơ sở thứ hai" });
  await send({ conversationId, message: "Cơ sở nào cũng được" });
  assert.match(calls[1]!, /Khám da liễu ở Trung Tâm/);
  assert.match(calls[2]!, /Trung Tâm A.*Trung Tâm B/);
  assert.deepEqual(queries[1], { ...filters, startDate: "2026-11-18", branch: "Trung Tâm B" });
  assert.deepEqual(queries[2], { ...filters, startDate: "2026-11-18" });
});

test("replays retries without a second model call and rejects stale or conflicting requests", async t => {
  const { send, calls, turns } = await fixture(t, [call(filters)], [found]);
  const payload = { messageId: randomUUID(), message: "Da liễu chiều mai" };
  const first = (await send(payload)).json();
  assert.deepEqual((await send(payload)).json(), first);
  assert.equal((await send({ ...payload, message: "Ngày khác" })).statusCode, 409);
  const next = { conversationId: first.conversationId, message: "Buổi sáng?" };
  assert.equal((await send({ ...next, expectedVersion: 2 })).statusCode, 409);
  assert.equal((await send({ ...next, filters })).statusCode, 400);
  assert.equal((await send({ ...next, conversationId: randomUUID() })).statusCode, 404);
  assert.equal((await send({ ...next, conversationId: "invalid" })).statusCode, 400);
  assert.equal(turns.length, 1);
  assert.equal(calls.length, 1);
});

test("a failed model call leaves no partial turn", async t => {
  const { send, turns } = await fixture(t, [call(filters, "unexpected")]);
  assert.equal((await send({ message: "Tìm lịch" })).statusCode, 502);
  assert.equal(turns.length, 0);
});

const patient = { patientId: 15, patientName: "Tên bệnh nhân mẫu", feeName: "Khám", feePrice: 150000 };
const details = {
  ...patient, initialSymptoms: "Dữ liệu riêng tư", visitReason: "Lý do riêng tư", confirmationCode: "653210",
};
const preview: Turn["response"] = {
  status: "AWAITING_CONFIRMATION", message: "Xác nhận 653210", draft: details, schedules: [slot], branches: [],
};
const created: Turn["response"] = {
  status: "APPOINTMENT_CREATED", message: "Đã tạo lịch", schedules: [], branches: [],
  appointment: {
    appointmentId: 65, appointmentCode: "APT-A1B2C3D4", queueNum: 1, doctorScheduleId: 12,
    doctorName: slot.doctorName, scheduleDate: slot.scheduleDate, shift: "AFTERNOON",
    roomCode: "P01", appointmentTime: "13:00 - 17:00", status: "PENDING", paymentStatus: "UNPAID",
    expectedPaymentAmount: 150000, paymentExpiresAt: "2026-11-17T09:10:00",
  },
};

test("routes selection and confirmation outside the model and omits booking details on later searches", async t => {
  const { send, reload, calls, bookingCalls, bookingResponses } = await fixture(t, [call(filters), call(filters)], [found, found]);
  bookingResponses.push(
    { ...preview, status: "ASK_SYMPTOMS", message: "Triệu chứng?", draft: patient },
    { ...preview, status: "ASK_REASON", message: "Lý do?", draft: { ...patient, initialSymptoms: details.initialSymptoms } },
    preview, preview, created,
  );
  const { conversationId } = (await send({ message: "Da liễu chiều mai" })).json();
  for (const message of ["Tôi chọn ca thứ nhất", details.initialSymptoms, details.visitReason, "Tôi chưa xác nhận"]) {
    assert.equal((await send({ message, conversationId })).statusCode, 200);
  }
  assert.equal(calls.length, 1);
  assert.equal(bookingCalls[0]!.selection, 1);
  const confirmation = { message: "Xác nhận 653210", conversationId, messageId: randomUUID() };
  const saved = (await send(confirmation)).json();
  assert.deepEqual(saved.appointment, created.appointment);
  assert.deepEqual((await send(confirmation)).json(), saved);
  assert.deepEqual(bookingCalls.map(c => c.action), ["SELECT", "REPLY", "REPLY", "REPLY", "CONFIRM"]);
  assert.equal((await reload(conversationId)).json().version, 6);
  assert.equal((await send({ message: "Tìm lịch da liễu chiều mai", conversationId })).statusCode, 200);
  assert.equal(calls.length, 2);
  for (const value of [patient.patientName, details.initialSymptoms, details.visitReason, "653210", "APT-A1B2C3D4"]) {
    assert.ok(!calls[1]!.includes(value));
  }
});

test("requires the displayed code or the exact preview version and rejects client-supplied booking fields", async t => {
  const { send, calls, turns, bookingCalls, bookingResponses } = await fixture(t, []);
  const conversationId = randomUUID();
  turns.push({ conversationId, version: 1, messageId: randomUUID(), message: "Lý do", response: preview });
  for (const forged of [{ patientId: 99 }, { doctorScheduleId: 22 }, { action: "CONFIRM" }, { feeId: 1 }]) {
    assert.equal((await send({ message: "Xác nhận", conversationId, ...forged })).statusCode, 400);
  }
  bookingResponses.push(preview, preview, preview, created);
  for (const message of ["Xác nhận 000000", "Xác nhận đặt lịch", "Xác nhận 653210 nhưng đổi ngày"]) {
    assert.equal((await send({ message, conversationId })).json().status, "AWAITING_CONFIRMATION");
  }
  const payload = { message: "Xác nhận đặt lịch", conversationId };
  assert.equal((await send({ ...payload, expectedVersion: 1 })).statusCode, 409);
  assert.equal((await send({ ...payload, expectedVersion: 4 })).json().status, "APPOINTMENT_CREATED");
  assert.deepEqual(bookingCalls.map(c => c.action), ["REPLY", "REPLY", "REPLY", "CONFIRM"]);
  assert.equal(calls.length, 0);
});

function useTestEmbeddings(t: TestContext) {
  t.mock.method(specialtyMatcher, "match", async (symptoms: string[], active: typeof offeredSpecialties) =>
    symptoms.includes("ho, sổ mũi") ? active.filter(item => item.specialtyName === "Tai mũi họng") : []);
}

test("recommends active specialties from symptoms and waits for a choice before searching", async t => {
  useTestEmbeddings(t);
  const ent = { specialtyId: 19, specialtyName: "Tai mũi họng" };
  const { calls, queries, send, reload, setSpecialties, bookingCalls } = await fixture(t, [
    call({ symptoms: ["ho, sổ mũi"], startDate: "TOMORROW", shift: "MORNING", branch: "Cơ sở 1" }, "recommend_specialties"),
  ], [{ ...found, schedules: [{ ...slot, specialtyName: ent.specialtyName }] }]);
  setSpecialties([...offeredSpecialties, ent]);
  const response = await send({ message: "Tôi ho, sổ mũi, muốn khám sáng mai ở cơ sở 1" });
  assert.equal(response.statusCode, 200);
  const first = response.json();
  assert.equal(first.status, "CLARIFY");
  assert.deepEqual(first.specialties, [ent]);
  assert.match(first.message, /1\. Tai mũi họng/);
  assert.deepEqual(first.filters, { startDate: "2026-11-18", shift: "MORNING", branch: "Cơ sở 1" });
  assert.equal(queries.length, 0);
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /recommend_specialties/);
  assert.doesNotMatch(calls[0]!, /select_specialties|activeSpecialties/);
  assert.deepEqual((await reload(first.conversationId)).json().current.specialties, [ent]);

  const next = await send({ conversationId: first.conversationId, message: "Chọn khoa 1" });
  assert.equal(next.json().status, "FOUND");
  assert.deepEqual(queries, [{ ...first.filters, specialty: ent.specialtyName, specialtyId: String(ent.specialtyId) }]);
  assert.equal(calls.length, 1);
  assert.equal(bookingCalls.length, 0);
});

test("keeps the recommended choices when a patient supplies the date before choosing a specialty", async t => {
  useTestEmbeddings(t);
  const ent = { specialtyId: 19, specialtyName: "Tai mũi họng" };
  const { send, queries, setSpecialties } = await fixture(t, [
    call({ symptoms: ["ho, sổ mũi"], startDate: null, endDate: null, branch: null, shift: null }, "recommend_specialties"),
    call({ startDate: "TOMORROW" }),
  ], [{ ...found, schedules: [{ ...slot, specialtyName: ent.specialtyName }] }]);
  setSpecialties([ent, ...offeredSpecialties]);
  const first = (await send({ message: "Ho, sổ mũi" })).json();
  assert.equal(first.filters, undefined);
  const next = (await send({ conversationId: first.conversationId, message: "Tôi muốn khám ngày mai" })).json();
  assert.equal(next.status, "CLARIFY");
  assert.deepEqual(next.specialties, [ent]);
  assert.deepEqual(queries, []);
  await send({ conversationId: first.conversationId, message: "Tai mũi họng" });
  assert.deepEqual(queries, [{ startDate: "2026-11-18", specialty: ent.specialtyName, specialtyId: "19" }]);
});

test("keeps prior search constraints and refreshes withdrawn recommendations", async t => {
  useTestEmbeddings(t);
  const ent = { specialtyId: 19, specialtyName: "Tai mũi họng" };
  const { send, queries, setSpecialties } = await fixture(t, [
    call({ startDate: "TOMORROW", shift: "MORNING", branch: "Cơ sở 1" }),
    call({ symptoms: ["ho, sổ mũi"], startDate: null, endDate: null, shift: null, branch: null }, "recommend_specialties"),
    call({ shift: "AFTERNOON" }),
  ]);
  setSpecialties([ent, ...offeredSpecialties]);
  const first = (await send({ message: "Muốn khám sáng mai ở Cơ sở 1" })).json();
  const next = (await send({ message: "Tôi ho, sổ mũi nên chọn khoa nào?" })).json();
  assert.deepEqual(next.filters, first.filters);
  assert.deepEqual(next.specialties, [ent]);
  setSpecialties(offeredSpecialties);
  const changed = (await send({ message: "Đổi sang buổi chiều" })).json();
  assert.match(changed.message, /chọn lại chuyên khoa/);
  assert.deepEqual(changed.specialties, offeredSpecialties);
  assert.deepEqual(queries, []);
});

test("asks for more information when no specialty matches the active catalog", async t => {
  useTestEmbeddings(t);
  const { chat, queries, setSpecialties, calls } = await fixture(t, [
    call({ symptoms: [] }, "recommend_specialties"),
    call({ symptoms: ["ho, sổ mũi"] }, "recommend_specialties"),
    call({ symptoms: ["ho"] }, "recommend_specialties"),
  ]);
  const first = (await chat("Tôi thấy trong người không khỏe")).json();
  assert.equal(first.status, "CLARIFY");
  assert.match(first.message, /mô tả rõ hơn triệu chứng chính/);
  assert.equal(first.specialties, undefined);
  const missing = (await chat("Ho và sổ mũi")).json();
  assert.equal(missing.specialties, undefined);
  assert.equal(missing.message, first.message);
  setSpecialties([]);
  const second = (await chat("Tôi bị ho, khám khoa nào?")).json();
  assert.equal(second.message, first.message);
  assert.equal(second.specialties, undefined);
  assert.equal(calls.length, 3);
  assert.deepEqual(queries, []);
});

test("opens the live specialty menu directly and preserves only time and location constraints", async t => {
  const { calls, send, setSpecialties, queries } = await fixture(t, []);
  const menu = (await send({ message: "Chọn chuyên khoa" })).json();
  assert.deepEqual(menu.specialties, offeredSpecialties);
  const picked = (await send({ message: "Chọn khoa 2" })).json();
  assert.equal(picked.filters.specialtyId, 7);
  setSpecialties([offeredSpecialties[0]!]);
  const updated = (await send({ message: "CHON CHUYEN KHOA!" })).json();
  assert.deepEqual(updated.specialties, [offeredSpecialties[0]]);
  assert.equal(updated.filters, undefined);
  setSpecialties([]);
  const emptyMenu = (await send({ message: "Chọn chuyên khoa", newSession: true,
    filters: { ...filters, doctor: "An", branch: "Cơ sở 1" } })).json();
  assert.match(emptyMenu.message, /chưa có chuyên khoa/);
  assert.deepEqual(emptyMenu.filters, { startDate: "2026-11-18", shift: "AFTERNOON", branch: "Cơ sở 1" });
  assert.deepEqual(calls, []);
  assert.deepEqual(queries, []);
});

test("revalidates the selected specialty when a later turn supplies a date", async t => {
  const { send, setSpecialties, queries } = await fixture(t, [call({ startDate: "TOMORROW", shift: "MORNING" })], [found]);
  await send({ message: "Chọn chuyên khoa" });
  const picked = (await send({ message: "Chọn khoa 2" })).json();
  assert.equal(picked.filters.specialtyId, 7);
  setSpecialties([offeredSpecialties[0]!]);
  const refreshed = (await send({ message: "Sáng mai" })).json();
  assert.equal(refreshed.status, "CLARIFY");
  assert.deepEqual(refreshed.specialties, [offeredSpecialties[0]]);
  assert.deepEqual(refreshed.filters, { startDate: "2026-11-18", shift: "MORNING" });
  assert.deepEqual(queries, []);
  assert.equal((await send({ message: "Chọn khoa 1" })).json().status, "FOUND");
  assert.deepEqual(queries, [{ ...refreshed.filters, specialty: "Da liễu", specialtyId: "4" }]);
});

test("prioritizes urgent free text before draft, confirmation and payment actions without calling the model", async t => {
  const { calls, send, queries, turns, bookingCalls, reload } = await fixture(t, []);
  for (const status of ["ASK_SYMPTOMS", "ASK_REASON", "AWAITING_CONFIRMATION", "APPOINTMENT_CREATED", "PAYMENT_EXPIRED"] as const) {
    const conversationId = randomUUID();
    const payment = status === "APPOINTMENT_CREATED" || status === "PAYMENT_EXPIRED";
    turns.push({ conversationId, messageId: randomUUID(), version: 1, message: "Chọn ca 1",
      sessionStatus: payment ? (status === "PAYMENT_EXPIRED" ? status : "PENDING_PAYMENT") : "COLLECTING_INFO",
      response: { ...(payment ? created : preview), status } });
    const input = { conversationId, messageId: randomUUID(), expectedVersion: 1,
      message: "Mình ho sổ mũi và đang rất khó thở, không nói được trọn câu" };
    const warning = (await send(input)).json();
    assert.equal(warning.status, "CLARIFY");
    assert.match(warning.message, /gọi cấp cứu/);
    assert.equal(warning.draft, undefined);
    assert.equal(warning.appointment, undefined);
    assert.deepEqual(warning.schedules, []);
    assert.deepEqual((await send(input)).json(), warning);
    assert.equal((await reload(conversationId)).json().current.message, warning.message);
  }
  assert.deepEqual(bookingCalls, []);
  assert.deepEqual(queries, []);
  assert.deepEqual(calls, []);
});

test("an emergency takes priority over a new booking command and keeps the pending session", async t => {
  const { calls, send, turns, bookingCalls } = await fixture(t, []);
  const conversationId = randomUUID();
  turns.push({ conversationId, version: 1, messageId: randomUUID(), message: "Xác nhận",
    sessionStatus: "PENDING_PAYMENT", response: created });
  const warning = (await send({ conversationId, message: "Đặt lịch mới vì tôi đang đau ngực dữ dội" })).json();
  assert.equal(warning.conversationId, conversationId);
  assert.equal(warning.version, 2);
  assert.match(warning.message, /gọi cấp cứu/);
  assert.deepEqual(calls, []);
  assert.deepEqual(bookingCalls, []);
});

test("urgent details collected during booking stay out of later model calls", async t => {
  const { calls, send, turns } = await fixture(t, [call(filters)], [found]);
  const conversationId = randomUUID();
  turns.push({ conversationId, version: 1, messageId: randomUUID(), message: "Chọn ca 1",
    response: { ...preview, status: "ASK_SYMPTOMS", draft: patient } });
  const message = "Thông tin riêng của tôi, hiện tôi rất khó thở";
  assert.equal((await send({ message, conversationId })).json().emergency, true);
  assert.equal((await send({ message: "Tìm lịch da liễu chiều mai", conversationId })).json().status, "FOUND");
  assert.equal(calls.length, 1);
  assert.ok(!calls[0]!.includes(message));
});

test("still accepts the model emergency tool for reports not covered by local rules", async t => {
  const { chat, calls, queries } = await fixture(t, [call({}, "advise_emergency_care")]);
  const response = (await chat("Tôi thấy lồng ngực như bị một tảng đá đè lên")).json();
  assert.match(response.message, /gọi cấp cứu/);
  assert.equal(calls.length, 1);
  assert.deepEqual(queries, []);
});

test("shows urgent guidance without suggesting or searching for routine appointments", async t => {
  const { chat, queries, bookingCalls } = await fixture(t, [call({}, "advise_emergency_care")]);
  const response = (await chat("Tôi đang khó thở dữ dội, đặt lịch giúp tôi")).json();
  assert.equal(response.status, "CLARIFY");
  assert.match(response.message, /gọi cấp cứu/);
  assert.equal(response.specialties, undefined);
  assert.deepEqual(queries, []);
  assert.deepEqual(bookingCalls, []);
});

test("offers active specialties and preserves the date and shift when the patient picks a number", async t => {
  const { calls, queries, send, reload, setSpecialties } = await fixture(t, [
    call({ startDate: "2027-01-07", shift: "MORNING" }),
  ], [found]);
  const first = (await send({ message: "Đặt lịch sáng ngày 7/1/2027 khám đau dạ dày" })).json();
  assert.equal(first.status, "CLARIFY");
  assert.deepEqual(first.specialties, offeredSpecialties);
  assert.match(first.message, /2\. Tiêu hóa/);
  assert.deepEqual(first.filters, { startDate: "2027-01-07", shift: "MORNING" });
  assert.deepEqual((await reload(first.conversationId)).json().turns[0].response.specialties, offeredSpecialties);
  setSpecialties([...offeredSpecialties].reverse());
  const next = await send({ conversationId: first.conversationId, message: "Chọn khoa số 2" });
  assert.equal(next.json().status, "FOUND");
  assert.deepEqual(queries, [{ startDate: "2027-01-07", shift: "MORNING", specialty: "Tiêu hóa", specialtyId: "7" }]);
  assert.equal(calls.length, 1);
});

test("keeps a specialty selected by name while asking for the date", async t => {
  const { calls, queries, send } = await fixture(t, [call({ shift: "MORNING" }), call({ startDate: "TOMORROW" })], [found]);
  const first = (await send({ message: "Muốn khám buổi sáng" })).json();
  const next = (await send({ conversationId: first.conversationId, message: "tieu hoa" })).json();
  assert.equal(next.message, "Bạn muốn khám vào ngày nào?");
  assert.equal(next.filters.specialtyId, 7);
  assert.equal(calls.length, 1);
  const result = (await send({ conversationId: first.conversationId, message: "Ngày mai" })).json();
  assert.equal(result.status, "FOUND");
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0], { startDate: "TOMORROW", specialty: "Tiêu hóa", specialtyId: "7", shift: "MORNING" });
});

test("refreshes the menu when a shown specialty has been deactivated", async t => {
  const { queries, send, setSpecialties } = await fixture(t, [call({ startDate: "TOMORROW" })]);
  const first = (await send({ message: "Muốn khám ngày mai" })).json();
  setSpecialties([offeredSpecialties[0]!]);
  const next = (await send({ conversationId: first.conversationId, message: "2" })).json();
  assert.match(next.message, /chọn lại chuyên khoa/);
  assert.deepEqual(next.specialties, [offeredSpecialties[0]]);
  assert.equal(queries.length, 0);
});

test("resolves Vietnamese choices against the current specialty list, then the schedule list", async t => {
  const second = { ...slot, doctorScheduleId: 35, doctorName: "Bác sĩ thứ hai", roomCode: "B02" };
  const { calls, queries, send, reload, bookingCalls, bookingResponses } = await fixture(t, [
    call({ startDate: slot.scheduleDate, shift: slot.shift }),
  ], [{ ...found, schedules: [slot, second] }]);
  const { conversationId } = (await send({ message: "Tôi muốn khám chiều mai" })).json();
  const result = (await send({ conversationId, message: "hai" })).json();
  assert.deepEqual(queries, [{ startDate: slot.scheduleDate, shift: slot.shift, specialtyId: "7", specialty: "Tiêu hóa" }]);
  assert.match(result.message, /1\. .*Nguyễn Minh Đức.*P01/);
  assert.match(result.message, /2\. .*Bác sĩ thứ hai.*B02/);
  assert.equal((await reload(conversationId)).json().turns[1].response.message, result.message);
  bookingResponses.push(
    { ...preview, status: "ASK_SYMPTOMS", draft: patient, schedules: [second] },
    { ...preview, status: "ASK_SYMPTOMS", draft: patient, schedules: [slot] },
    { ...preview, status: "ASK_REASON", draft: { ...patient, initialSymptoms: "2" } },
  );
  const chosen = (await send({ conversationId, message: "hai" })).json();
  assert.equal(chosen.status, "ASK_SYMPTOMS");
  assert.equal(chosen.schedules[0].doctorScheduleId, 35);
  await send({ conversationId, message: "Đổi ca 1" });
  await send({ conversationId, message: "2" });
  assert.deepEqual(bookingCalls.map(c => [c.action, c.selection]), [
    ["SELECT", 2], ["SELECT", 1], ["REPLY", undefined],
  ]);
  assert.equal(calls.length, 1);
});

test("accepts equivalent choices for specialty two without a model inference", async t => {
  const replies = ["chọn khoa 2", "2", "hai", "Tiêu hóa", "chọn chuyên khoa thứ hai", "tieu hoa"];
  const { calls, send, turns, queries } = await fixture(t, [], replies.map(() => found));
  for (const message of replies) {
    const conversationId = randomUUID();
    turns.push({
      messageId: randomUUID(), conversationId, version: 1, message: "Tìm lịch",
      response: {
        status: "CLARIFY", message: "Bạn chọn khoa nào?", specialties: offeredSpecialties,
        schedules: [], branches: [], filters: { startDate: "2027-01-07", shift: "MORNING" },
      },
    });
    const response = (await send({ conversationId, message })).json();
    assert.equal(response.filters.specialtyId, 7);
    assert.equal(response.filters.specialty, "Tiêu hóa");
  }
  assert.equal(queries.length, replies.length);
  assert.equal(calls.length, 0);
});

test("continues without a local ID, including retries, and starts an isolated conversation on request", async t => {
  const { send, calls, reload } = await fixture(t, [call({ startDate: "TOMORROW" }), call(filters)], [found, found]);
  const first = (await send({ message: "Tìm lịch ngày mai" })).json();
  assert.equal((await reload("active")).json().session.conversationId, first.conversationId);
  const choice = { message: "hai", messageId: randomUUID() };
  const selected = (await send(choice)).json();
  assert.equal(selected.conversationId, first.conversationId);
  assert.equal(selected.version, 2);
  assert.equal(selected.filters.specialty, "Tiêu hóa");
  assert.deepEqual((await send(choice)).json(), selected);
  assert.match((await reload("active")).json().session.current.message, /1\. .*Nguyễn Minh Đức/);
  const reset = { conversationId: first.conversationId, message: "Tôi muốn đặt lịch mới", messageId: randomUUID() };
  const next = (await send(reset)).json();
  assert.notEqual(next.conversationId, first.conversationId);
  assert.equal(next.version, 1);
  assert.equal(next.status, "CLARIFY");
  assert.deepEqual((await send(reset)).json(), next);
  assert.equal(calls.length, 1);
  const third = (await send({ message: "Da liễu chiều mai", newSession: true })).json();
  assert.notEqual(third.conversationId, next.conversationId);
  assert.ok(!calls[1]!.includes("Tiêu hóa"));
});

test("routes payment updates and retries directly to HMS, and keeps completed chats read-only", async t => {
  const { send, turns, bookingCalls, bookingResponses, calls } = await fixture(t, [call(filters)], [found]);
  const conversationId = randomUUID();
  turns.push({ conversationId, version: 1, message: "Xác nhận", response: created, messageId: randomUUID() });
  const expired = { ...created, status: "PAYMENT_EXPIRED" as const };
  bookingResponses.push(expired, { ...found, status: "FOUND", message: "Chọn ca" });
  assert.equal((await send({ message: "Đã thanh toán chưa?" })).json().status, "PAYMENT_EXPIRED");
  turns.at(-1)!.sessionStatus = "PAYMENT_EXPIRED";
  assert.equal((await send({ message: "Tìm lại ca tương tự" })).json().status, "FOUND");
  assert.deepEqual(bookingCalls.map(c => c.action), ["REPLY", "RETRY"]);
  turns.push({ conversationId, version: 4, message: "", sessionStatus: "COMPLETED",
    response: { ...created, status: "COMPLETED" }, messageId: randomUUID() });
  assert.equal((await send({ message: "Xác nhận", conversationId })).statusCode, 409);
  assert.equal(calls.length, 0);
  const next = (await send({ message: "Tìm lịch Da liễu chiều mai", conversationId })).json();
  assert.notEqual(next.conversationId, conversationId);
  assert.equal(next.version, 1);
  assert.ok(!calls[0]!.includes("APT-A1B2C3D4"));
});

test("keeps manual booking available when embedding is unavailable", async t => {
  t.mock.method(specialtyMatcher, "match", async () => { throw new Error("Unavailable"); });
  const { send, queries } = await fixture(t, [
    call({ symptoms: ["ho"], startDate: "TOMORROW" }, "recommend_specialties"),
  ]);
  const result = await send({ message: "Tôi ho, muốn khám ngày mai" });
  assert.equal(result.statusCode, 200);
  assert.match(result.json().message, /Tạm thời chưa thể gợi ý chuyên khoa/);
  assert.equal(result.json().filters.startDate, "2026-11-18");
  assert.deepEqual(queries, []);
});

test("acknowledges a shift change before and after selecting the recommended specialty", async t => {
  useTestEmbeddings(t);
  const ent = { specialtyId: 19, specialtyName: "Tai mũi họng" };
  const afternoon = { ...slot, specialtyName: ent.specialtyName };
  const morning = { ...afternoon, shift: "MORNING", shiftStartTime: "07:00", shiftEndTime: "11:00" };
  const { send, setSpecialties, turns, queries, reload } = await fixture(t, [
    call({ symptoms: ["ho, sổ mũi"], startDate: "TOMORROW", shift: "MORNING" }, "recommend_specialties"),
    call({ shift: "AFTERNOON" }),
    call({ shift: "MORNING" }),
  ], [{ ...found, schedules: [afternoon] }, { ...found, schedules: [morning, { ...morning, doctorScheduleId: 13 }] }]);
  setSpecialties([ent]);
  const first = (await send({ message: "Tôi ho, sổ mũi, muốn khám sáng mai" })).json();
  const { conversationId } = first;
  const change = (await send({ conversationId, message: "Đổi sang buổi chiều được không?" })).json();
  assert.match(change.message, /chiều 18.11.2026/);
  assert.deepEqual(change.specialties, [ent]);
  assert.equal(queries.length, 0);
  const choice = (await send({ conversationId, message: "Chọn khoa 1" })).json();
  assert.match(choice.message, /1 ca khám Tai mũi họng vào chiều/);
  const moved = (await send({ conversationId, message: "Có ca sáng không" })).json();
  assert.match(moved.message, /2 ca khám Tai mũi họng vào sáng 18.11.2026/);
  assert.deepEqual(turns.at(-1)?.response.symptomGroups, ["ho, sổ mũi"]);
  assert.equal(moved.symptomGroups, undefined);
  assert.equal((await reload(conversationId)).json().current.symptomGroups, undefined);
  assert.doesNotMatch(JSON.stringify(queries), /sổ mũi/);
});

test("retries a sleeping matcher without asking for symptoms or inferring the date again", async t => {
  let attempts = 0;
  t.mock.method(specialtyMatcher, "match", async (symptoms: string[]) => {
    assert.deepEqual(symptoms, ["ho"]);
    if (++attempts === 1) throw new Error("Unavailable");
    return offeredSpecialties;
  });
  const { send, calls } = await fixture(t, [
    call({ symptoms: ["ho"], startDate: "TOMORROW", shift: "MORNING" }, "recommend_specialties"),
  ]);
  const first = (await send({ message: "Tôi ho, muốn đi khám sáng mai" })).json();
  assert.equal(first.retryRecommendation, true);
  const next = (await send({ message: "Thử gợi ý lại", conversationId: first.conversationId })).json();
  assert.equal(next.retryRecommendation, undefined);
  assert.deepEqual(next.specialties, offeredSpecialties);
  assert.deepEqual(next.filters, first.filters);
  assert.equal(calls.length, 1);
});

test("a clear refusal closes only a draft, never confirms or affects an existing reservation", async t => {
  const { send, turns, calls, bookingCalls, bookingResponses } = await fixture(t, []);
  const decline = "Thôi hôm nay tôi chưa muốn đặt nữa, để khi khác nhé.";
  for (const message of [decline, "Minh khong dat lich nua nhe", "Hủy", "Đúng", "Tôi không muốn hủy", "Hủy được không?", "Không đặt buổi sáng, đổi sang chiều"]) {
    const conversationId = randomUUID();
    turns.push({ conversationId, version: 1, messageId: randomUUID(), message: "Tái khám", response: preview });
    const cancel = [decline, "Minh khong dat lich nua nhe", "Hủy"].includes(message);
    bookingResponses.push(cancel ? { status: "DRAFT_CANCELLED", message: "Đã bỏ bản nháp", schedules: [], branches: [] } : preview);
    assert.equal((await send({ conversationId, message, expectedVersion: 1 })).statusCode, 200);
    assert.equal(bookingCalls.at(-1)?.action, cancel ? "CLOSE" : "REPLY", message);
  }
  const conversationId = randomUUID();
  turns.push({ conversationId, version: 1, messageId: randomUUID(), message: "Xác nhận", response: created });
  bookingResponses.push(created);
  await send({ conversationId, message: decline });
  assert.equal(bookingCalls.at(-1)?.action, "REPLY");
  assert.equal(calls.length, 0);
});

test("clears suggestions when switching to a manual specialty search", async t => {
  useTestEmbeddings(t);
  const { send, turns, setSpecialties } = await fixture(t, [
    call({ symptoms: ["ho, sổ mũi"], startDate: "TOMORROW" }, "recommend_specialties"),
  ], [found]);
  setSpecialties([...offeredSpecialties, { specialtyId: 19, specialtyName: "Tai mũi họng" }]);
  const { conversationId } = (await send({ message: "Ho, sổ mũi, muốn khám ngày mai" })).json();
  await send({ conversationId, message: "Chọn chuyên khoa" });
  const next = (await send({ conversationId, message: "Chọn khoa 1" })).json();
  assert.equal(next.filters.specialty, "Da liễu");
  assert.equal(turns.at(-1)?.response.symptomGroups, undefined);
});

test("a yes to a single recommendation lists schedules without creating a draft", async t => {
  useTestEmbeddings(t);
  const ent = { specialtyId: 19, specialtyName: "Tai mũi họng" };
  const { send, bookingCalls, setSpecialties } = await fixture(t, [
    call({ symptoms: ["ho, sổ mũi"], startDate: "TOMORROW" }, "recommend_specialties"),
  ], [{ ...found, schedules: [{ ...slot, specialtyName: ent.specialtyName }] }]);
  setSpecialties([ent]);
  const { conversationId } = (await send({ message: "Ho, sổ mũi, muốn khám ngày mai" })).json();
  const next = (await send({ conversationId, message: "Có nhé" })).json();
  assert.equal(next.status, "FOUND");
  assert.equal(next.filters.specialtyId, ent.specialtyId);
  assert.deepEqual(bookingCalls, []);
});
