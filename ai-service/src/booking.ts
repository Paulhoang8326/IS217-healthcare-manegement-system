import { tool } from "@langchain/core/tools";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { runAgent } from "./agent.js";
import { choiceNumber, normalizeChoice } from "./choices.js";
import type { ChatResponse, Filters, HmsClient, ReplacedSession, Turn } from "./hms.js";

function selectedIndex(message: string, previous?: ChatResponse) {
  if (!previous) return undefined;
  const text = normalizeChoice(message);
  if (previous.draft) {
    if (!/^(?:(?:toi|minh) (?:muon )?)?(?:doi(?: sang)?|chon(?: lai)?) ca /.test(text)) return undefined;
  } else if (previous.status === "FOUND") {
    if (previous.schedules.length === 1 && /^(?:(?:toi|minh) )?(?:chon|dat)(?: lich)? ca nay$/.test(text)) return 1;
  } else {
    return undefined;
  }
  return choiceNumber(message, "schedule");
}

const workflow = Annotation.Root({ turn: Annotation<Turn>() });

type Input = {
  conversationId?: string;
  messageId: string;
  message: string;
  expectedVersion?: number;
  replaces?: ReplacedSession;
  history: Turn[];
  filters?: Filters;
};

export async function runTurn(model: ChatOpenAI, hms: HmsClient, input: Input, signal: AbortSignal) {
  const { conversationId, messageId, message, history, filters } = input;
  const last = history.at(-1);
  const previous = last?.response;
  const version = last?.version ?? 0;
  const selection = selectedIndex(message, previous);
  const command = message.toLowerCase().normalize("NFC");
  const confirming = previous?.status === "AWAITING_CONFIRMATION" && (
    (input.expectedVersion === version && ["xác nhận", "xác nhận đặt lịch"].includes(command)) ||
    (previous.draft?.confirmationCode !== undefined && command === "xác nhận " + previous.draft.confirmationCode)
  );

  function route() {
    if (confirming) return "create_appointment";
    if (previous?.draft || selection !== undefined || (conversationId && /^xác nhận(?: |$)/.test(command))) {
      return "booking";
    }
    return "search";
  }

  // Only this workflow can invoke the write tool. Its inputs come from the authenticated turn.
  const createAppointment = tool(async () => {
    if (!confirming || !conversationId) throw new Error("Missing booking confirmation");
    return hms.booking(conversationId, { action: "CONFIRM", message, messageId, expectedVersion: version });
  }, {
    name: "create_appointment",
    description: "Tạo lịch từ bản nháp bệnh nhân vừa xác nhận.",
    schema: z.strictObject({}),
  });

  const graph = new StateGraph(workflow)
    .addNode("search", async () => {
      const response = await runAgent(model, hms, { message, filters, history }, signal);
      const selected = response.filters?.specialtyId;
      if (selected && previous?.symptomGroups?.length && !response.symptomGroups
        && (selected === previous.filters?.specialtyId || previous.specialties?.some(item => item.specialtyId === selected))) {
        response.symptomGroups = previous.symptomGroups;
      }
      return { turn: await hms.append({
        conversationId, messageId, message, expectedVersion: version, response, replaces: input.replaces,
      }) };
    })
    .addNode("booking", async () => {
      if (!conversationId) throw new Error("Missing conversation");
      const validChoice = selection !== undefined && selection >= 1 && selection <= 5;
      const turn = await hms.booking(conversationId, {
        action: validChoice ? "SELECT" : "REPLY",
        selection: validChoice ? selection : undefined,
        message, messageId, expectedVersion: version,
      });
      return { turn };
    })
    .addNode("create_appointment", async () => ({ turn: await createAppointment.invoke({}, { signal }) }))
    .addConditionalEdges(START, route, ["search", "booking", "create_appointment"])
    .addEdge("search", END)
    .addEdge("booking", END)
    .addEdge("create_appointment", END)
    .compile();

  const result = await graph.invoke({}, { signal });
  return result.turn;
}
