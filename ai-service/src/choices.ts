const numbers = new Map<string, number>([
  ["mot", 1], ["nhat", 1], ["dau", 1], ["dau tien", 1], ["hai", 2],
  ["ba", 3], ["tu", 4], ["bon", 4], ["nam", 5], ["sau", 6], ["bay", 7],
  ["tam", 8], ["chin", 9], ["muoi", 10],
]);

export function normalizeChoice(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d")
    .replace(/\s+/g, " ").replace(/[.!]+$/, "").trim();
}

export function choiceNumber(message: string, kind: "specialty" | "schedule") {
  const text = normalizeChoice(message)
    .replace(/^(?:toi|minh)(?: muon)? /, "")
    .replace(/ (?:nhe|a)$/, "");
  if (kind === "specialty" && text.startsWith("thu ")) return undefined;
  const choice = kind === "schedule"
    ? text.replace(/^(?:chon(?: lai)?|dat(?: lich)?|doi(?: sang)?) /, "").replace(/^ca(?: kham)? /, "")
    : text.replace(/^chon /, "").replace(/^(?:chuyen )?khoa /, "");
  const number = choice.replace(/^(?:so|thu) /, "");
  return /^\d+$/.test(number) ? Number(number) : numbers.get(number);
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
    cancelDraft: /^(?:huy|huy dat lich|huy ban nhap|dung lai)$/.test(text),
    close: /^(?:dong|ket thuc) (?:phien|cuoc tro chuyen|hoi thoai|doan chat)$/.test(text),
  };
}
