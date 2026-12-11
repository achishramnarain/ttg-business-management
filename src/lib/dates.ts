const SAST = '+02:00';

export function todayRangeSast() {
  const now = new Date(Date.now() + 2 * 3600 * 1000);
  const day = now.toISOString().slice(0, 10);
  const next = new Date(now.getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  return { start: `${day}T00:00:00${SAST}`, end: `${next}T00:00:00${SAST}` };
}

export function fromLocalInput(value: string) {
  return `${value}:00${SAST}`;
}

export function toLocalInput(iso: string) {
  return new Date(new Date(iso).getTime() + 2 * 3600 * 1000).toISOString().slice(0, 16);
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-ZA', {
    timeZone: 'Africa/Johannesburg',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-ZA', {
    timeZone: 'Africa/Johannesburg',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function greeting() {
  const hour = new Date(Date.now() + 2 * 3600 * 1000).getUTCHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export const rand = (n: number) =>
  'R ' + n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
