import { z } from "zod";
import { choiceNumber, normalizeChoice } from "./choices.js";
import type { ChatResponse, Filters } from "./hms.js";

export const symptomIntent = z.enum([
  "DESCRIBE_SYMPTOMS", "SUPPLEMENT_SYMPTOMS", "CORRECT_SYMPTOMS", "ASK_SPECIALTY",
]);
export const searchIntent = z.enum([
  "SELECT_SPECIALTY", "SELECT_DOCTOR", "SEARCH_SCHEDULE", "UPDATE_FILTERS",
]);
export const conversationalIntent = z.enum(["GREETING", "OTHER"]);

export function bookingIntent(message: string, previous: ChatResponse | undefined, versionMatches: boolean) {
  const command = message.toLowerCase().normalize("NFC");
  const code = previous?.draft?.confirmationCode;
  if (previous?.status === "AWAITING_CONFIRMATION" && (
    (versionMatches && ["xác nhận", "xác nhận đặt lịch"].includes(command)) ||
    (code !== undefined && command === "xác nhận " + code)
  )) return { intent: "CONFIRM_BOOKING" } as const;

  const text = normalizeChoice(message);
  const changingSlot = previous?.draft && /^(?:(?:toi|minh) (?:muon )?)?(?:doi(?: sang)?|chon(?: lai)?) ca /.test(text);
  if (previous?.status === "FOUND" || changingSlot) {
    const thisSlot = previous.status === "FOUND" && previous.schedules.length === 1 &&
      /^(?:(?:toi|minh) )?(?:chon|dat)(?: lich)? ca nay$/.test(text);
    const selection = thisSlot ? 1 : choiceNumber(message, "schedule");
    if (selection !== undefined) return { intent: "SELECT_SCHEDULE", selection } as const;
  }
  if (previous?.draft) {
    if (text === "sua trieu chung") return { intent: "CORRECT_SYMPTOMS" } as const;
    if (previous.status === "ASK_REASON") return { intent: "PROVIDE_REASON" } as const;
    if (previous.status === "ASK_SYMPTOMS") return { intent: "DESCRIBE_SYMPTOMS" } as const;
    return { intent: "DRAFT_REPLY" } as const;
  }
  if (previous && /^xác nhận(?: |$)/.test(command)) return { intent: "DRAFT_REPLY" } as const;
  return undefined;
}

// Only match a complete date reply. A sentence such as "đau từ hôm nay" describes symptoms.
export function dateIntent(message: string): Filters | undefined {
  const text = message.toLowerCase().normalize("NFC").trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  const match = /^(?:đổi (?:sang )?|còn )?(?:(?:buổi )?(sáng|chiều) )?(hôm nay|hom nay|mai|ngày mai|ngay mai|mốt|ngày mốt|ngay mot|ngày kia)(?: nhé| ạ)?$/.exec(text);
  if (!match) return undefined;
  const day = normalizeChoice(match[2]!).replace(/^ngay /, "");
  const startDate = day === "mai" ? "TOMORROW" : day === "hom nay" ? "TODAY" : "DAY_AFTER_TOMORROW";
  return match[1] ? { startDate, shift: match[1] === "sáng" ? "MORNING" : "AFTERNOON" } : { startDate };
}

export function conversationReply(intent: z.infer<typeof conversationalIntent>) {
  return intent === "GREETING"
    ? "Chào bạn! Bạn muốn tìm lịch khám hay cần mình gợi ý chuyên khoa theo triệu chứng?"
    : "Mình có thể gợi ý chuyên khoa và tìm ca khám. Bạn muốn khám khoa nào hoặc đang gặp triệu chứng gì?";
}

export const symptomQuestion = z.enum(["LOCATION", "SIDE", "ONSET", "SKIN", "FACE", "LEG"]);

export function missingSymptomDetail(symptoms: string[]) {
  const text = normalizeChoice(symptoms.join(" ")).replace(/[?,]+$/, "")
    .replace(/^(?:toi|minh) /, "").replace(/^bi /, "");
  if (text === "dau") return "Bạn bị đau ở vị trí nào trên cơ thể?";
  if (text === "sung") return "Bạn bị sưng ở vị trí nào và từ khi nào?";
  if (text === "ngua") return "Bạn bị ngứa ở vùng nào? Có kèm nổi mẩn đỏ không?";
  if (/^(?:(?:sung|phu) chan|chan (?:toi )?(?:bi )?(?:sung|phu))$/.test(text)) {
    return "Bạn bị sưng một chân hay cả hai chân? Tình trạng này bắt đầu từ khi nào?";
  }
}

export function followUpQuestion(question?: z.infer<typeof symptomQuestion>) {
  switch (question) {
    case "LOCATION": return "Bạn thấy khó chịu ở vị trí nào trên cơ thể?";
    case "SIDE": return "Bạn gặp triệu chứng ở một bên hay cả hai bên?";
    case "ONSET": return "Bạn bắt đầu gặp triệu chứng này từ khi nào?";
    case "SKIN": return "Vùng da nào bị ảnh hưởng? Bạn có thấy ngứa hoặc nổi mẩn đỏ không?";
    case "FACE": return "Bạn đau ở vùng hàm, quanh mắt hay vùng mũi?";
    case "LEG": return "Bạn đau ở đầu gối, bắp chân hay bàn chân?";
    default: return "Mình chưa đủ thông tin để gợi ý khoa. Bạn có thể mô tả rõ hơn triệu chứng chính và thời gian bắt đầu không?";
  }
}
