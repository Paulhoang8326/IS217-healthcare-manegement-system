const numbers = new Map<string, number>([
  ["một", 1], ["nhất", 1], ["đầu", 1], ["đầu tiên", 1], ["hai", 2],
  ["ba", 3], ["tư", 4], ["bốn", 4], ["năm", 5], ["sáu", 6], ["bảy", 7],
  ["tám", 8], ["chín", 9], ["mười", 10],
]);
const unaccentedNumbers = new Map(Array.from(numbers, ([word, number]) => [normalizeChoice(word), number]));

export function normalizeChoice(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d")
    .replace(/\s+/g, " ").replace(/[.!]+$/, "").trim();
}

export function choiceNumber(message: string, kind: "specialty" | "schedule") {
  const original = message.toLowerCase().normalize("NFC").trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "");
  const text = normalizeChoice(original)
    .replace(/^(?:toi|minh)(?: muon)? /, "")
    .replace(/ (?:nhe|a)$/, "");
  if (text.startsWith("thu ")) return undefined;
  const choice = kind === "schedule"
    ? text.replace(/^(?:chon(?: lai)?|dat(?: lich)?|doi(?: sang)?) /, "").replace(/^ca(?: kham)? /, "")
    : text.replace(/^chon /, "").replace(/^(?:chuyen )?khoa /, "");
  const number = choice.replace(/^(?:so|thu) /, "");
  if (/^\d+$/.test(number)) return Number(number);
  if (!unaccentedNumbers.has(number)) return undefined;

  // Keep the tone of the number itself: "mốt" is a date, "một" is a choice.
  const words = original.split(" ");
  if (["nhe", "a"].includes(normalizeChoice(words.at(-1)!))) words.pop();
  const word = words.slice(-number.split(" ").length).join(" ");
  if (word !== number) return numbers.get(word);
  if (text === number && ["mot", "dau", "sau"].includes(number)) return undefined;
  return unaccentedNumbers.get(number);
}

// Accept complete requests to stop. A negation, question or request to change a slot must keep the draft.
function declinesBooking(message: string) {
  if (/^(?:(?:tôi|minh|mình|em) )?(?:muốn )?dừng(?: lại)?(?: nhé)?[.!]*$/iu.test(message)) return true;
  const text = normalizeChoice(message).replace(/[,;…]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^thoi /, "").replace(/^hom nay /, "").replace(/^(toi|minh|em) /, "")
    .replace(/ (nhe|nha|a|di|voi|giup (toi|minh|em))$/, "")
    .replace(/ (de |hen )?(khi khac|luc khac|lan sau|hom khac)( dat( lai)?)?$/, "");
  return /^(?:chua|khong)(?: muon| can)? dat(?: lich)?(?: kham)?(?: nua)?$/.test(text)
    || /^(?:muon |xin |cho (?:toi|minh|em) )?(?:huy(?: ban nhap| dat lich| lich kham| lich)?|bo ban nhap|dung (?:lai|dat lich))$/.test(text)
    || /^(?:de (?:khi khac|luc khac|lan sau|hom khac)(?: dat(?: lai)?)?|thoi)$/.test(text);
}

export function sessionCommand(message: string) {
  const text = normalizeChoice(message).replace(/^(?:toi|minh) (?:muon )?/, "").replace(/ (?:nhe|a)$/, "");
  const restart = /^(?:\/new|(?:bat dau |tao |mo )?(?:phien|cuoc tro chuyen|hoi thoai|doan chat|lich kham) moi|dat (?:mot )?lich(?: kham)? moi)(?: |$)/.exec(text);
  return {
    restart: Boolean(restart),
    emptyRestart: restart?.[0] === text,
    search: /^(?:tim|dat) (?:lich|ca)(?: |$)/.test(text),
    confirm: /^xac nhan(?: |$)/.test(text),
    retry: /^(?:tim lai(?: ca(?: tuong tu)?| lich)?|dat lai|ca tuong tu)$/.test(text),
    yes: /^(?:co|dong y)$/.test(text),
    no: /^(?:khong|thoi|khong can)$/.test(text),
    intent: declinesBooking(message) ? "CANCEL_BOOKING" : undefined,
    cancelDraft: /^(?:huy|huy dat lich|huy ban nhap|dung lai)$/.test(text),
    close: /^(?:dong|ket thuc) (?:phien|cuoc tro chuyen|hoi thoai|doan chat)$/.test(text),
  };
}
