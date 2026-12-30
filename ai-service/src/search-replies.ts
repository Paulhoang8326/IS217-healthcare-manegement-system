import type { Filters, SearchResult } from "./hms.js";

function day(value: string) {
  return value.split("-").reverse().join("/");
}

function when(filters: Filters) {
  const shift = filters.shift === "MORNING" ? "sáng" : filters.shift === "AFTERNOON" ? "chiều" : "";
  if (!filters.startDate) return shift ? "buổi " + shift : "";
  const start = day(filters.startDate);
  if (filters.endDate && filters.endDate !== filters.startDate) {
    return (shift ? "các buổi " + shift + " " : "các ngày ") + "từ " + start + " đến " + day(filters.endDate);
  }
  return (shift || "ngày") + " " + start;
}

export function refineChoice(filters: Filters, previous?: Filters) {
  const time = when(filters);
  const changedTime = time && time !== (previous && when(previous));
  const changedBranch = filters.branch && filters.branch !== previous?.branch;
  const location = changedBranch ? " tại " + filters.branch : "";
  const update = changedTime || changedBranch
    ? (previous?.startDate ? "Được nhé, mình sẽ tìm ca" : "Mình sẽ tìm ca") + (changedTime ? " vào " + time : "") + location + ". "
    : "";
  return update + (filters.startDate ? "Bạn chọn chuyên khoa để xem các ca còn trống nhé." : "Bạn muốn khám chuyên khoa nào?");
}

export function reply(result: SearchResult, filters: Filters, prior?: Filters) {
  const slots = result.schedules;
  const first = slots[0];
  const changedShift = prior?.shift && filters.shift && filters.shift !== prior.shift;
  const messages = {
    UNKNOWN_BRANCH: "Mình chưa tìm thấy cơ sở này. Bạn kiểm tra lại tên hoặc cho mình biết khu vực muốn khám nhé.",
    AMBIGUOUS_BRANCH: "Có vài cơ sở cùng khớp với tên bạn nhập. Bạn muốn khám ở đâu?",
    EMPTY: "Chưa có ca trống vào " + when(filters) + ". Bạn muốn thử buổi khác, đổi ngày hay tìm ở cơ sở khác?",
    FOUND: "",
  };
  if (first) {
    const sameTime = slots.every(s => s.shift === first.shift && s.scheduleDate === first.scheduleDate);
    const time = sameTime ? when({ startDate: first.scheduleDate, shift: first.shift }) : when(filters);
    const specialty = first.specialtyName && slots.every(s => s.specialtyName === first.specialtyName)
      ? " " + first.specialtyName : "";
    const count = String(slots.length);
    const intro = changedShift ? "Có nhé! Mình tìm thấy " : "Mình tìm thấy ";
    const action = slots.length === 1 ? "Bạn chọn ca bên dưới nếu thấy phù hợp nhé." : "Bạn muốn chọn ca nào?";
    messages.FOUND = intro + count + " ca khám" + specialty + " vào " + time + ". " + action;
  }
  return { ...result, filters, message: messages[result.status] };
}
