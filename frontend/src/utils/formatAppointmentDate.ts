// The API returns a calendar date, not an instant. Keep the day in every time zone.
export function formatAppointmentDate(value?: string | null): string {
  const parts = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return 'Chưa có ngày khám';
  const [, year, month, day] = parts;
  return `${day}/${month}/${year}`;
}

const MINUTES_PER_PATIENT = 5;

export function estimateAppointmentTime(
  appointmentTime?: string | null,
  queueNumber?: number | null,
): string | null {
  if (!queueNumber || !Number.isInteger(queueNumber) || queueNumber < 1) return null;

  const start = appointmentTime?.split('-')[0].trim();
  const match = start && /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(start);
  if (!match) return null;

  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const minutes = startMinutes + (queueNumber - 1) * MINUTES_PER_PATIENT;
  if (minutes >= 24 * 60) return null;

  const hour = String(Math.floor(minutes / 60)).padStart(2, '0');
  return `${hour}:${String(minutes % 60).padStart(2, '0')}`;
}
