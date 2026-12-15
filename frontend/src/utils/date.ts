// "yyyy-MM-dd" in the browser's local time zone. toISOString() would give the
// UTC date, which is the previous day before 07:00 in Vietnam.
export const toLocalDateString = (date: Date = new Date()): string => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};
