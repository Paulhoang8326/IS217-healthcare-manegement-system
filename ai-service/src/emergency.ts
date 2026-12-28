import { normalizeChoice } from "./choices.js";
import type { ChatResponse } from "./hms.js";

export function emergencyGuidance(): ChatResponse {
  return {
    status: "CLARIFY", emergency: true, branches: [], schedules: [],
    message: "Triệu chứng bạn mô tả có thể cần cấp cứu. Hãy gọi cấp cứu hoặc đến khoa Cấp cứu gần nhất ngay.",
  };
}

// Draft and payment messages stay local. Match explicit warnings even if the model is offline.
const signals = [
  /\b(?:rat kho tho|kho tho (?:du doi|nghiem trong|nang|qua|lam)|tho (?:hon hen|ngap ca)|ngung tho|ngat tho)\b/g,
  /\bkho tho[, ]+(?:(?:va|den noi|den muc) )?khong (?:the )?noi (?:duoc|noi|tron|het|thanh)\b/g,
  /\b(?:khong the tho|khong tho (?:noi|duoc)|tho khong (?:noi|duoc))\b(?! (?:duoc )?(?:bang|qua) (?:duong )?mui\b)/g,
  /\b(?:dau that nguc|rat dau nguc|(?:dau|tuc|nang) nguc (?:du doi|dot ngot|khong het|qua|lam|lan (?:ra|xuong|len)))\b/g,
  /\b(?:(?:dau|tuc) )?nguc (?:kieu |nhu )?(?:bi )?(?:de ep|bop nghet|bop chat|siet chat)\b/g,
  /\b(?:bat tinh|mat y thuc|goi (?:mai )?khong (?:tinh|day|dap ung|phan ung)|moi tim tai)\b/g,
  /\b(?:dot nhien|dot ngot|bong nhien) (?:bi )?(?:meo mieng|noi diu|noi ngong|yeu (?:liet )?(?:nua nguoi|mot ben)|liet nua nguoi)\b/g,
  /\b(?:chay mau (?:mai )?khong (?:cam|ngung)|khong (?:the )?cam (?:duoc )?mau)\b/g,
  /\b(?:dot nhien|dot ngot|bong nhien) (?:bi )?sung (?:luoi|hong|moi)\b/g,
  /\b(?:can|goi) (?:xe )?cap cuu\b/g,
];

export function hasEmergencySignal(message: string) {
  const text = normalizeChoice(message).replace(/\b(?:ko|khong co trieu chung)\b/g, "khong");
  if (/^cap cuu(?: voi| giup toi)?$/.test(text)) return true;
  for (const pattern of signals) {
    for (const hit of text.matchAll(pattern)) {
      const before = text.slice(0, hit.index).trimEnd();
      if (/\b(?:khong|chua|chang|khong he|khong con|da het)(?: co)?(?: bi| thay| thay bi| dang)?$/.test(before)) continue;
      return true;
    }
  }
  return false;
}
