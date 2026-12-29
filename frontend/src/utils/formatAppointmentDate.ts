// The API returns a calendar date, not an instant. Keep the day in every time zone.
export function formatAppointmentDate(value?: string | null): string {
  const parts = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return 'Chưa có ngày khám';
  const [, year, month, day] = parts;
  return `${day}/${month}/${year}`;
}
