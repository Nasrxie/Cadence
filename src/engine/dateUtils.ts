export function getLocalTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function formatDateEditorial(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[d.getUTCDay()]}, ${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function getDayLetter(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const dayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return dayLetters[d.getUTCDay()];
}

export function getDayOfMonth(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.getUTCDate();
}

export function getCircadianGreetingLabel(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Morning Rhythm';
  if (hour < 17) return 'Midday Rhythm';
  return 'Evening Rhythm';
}

export function getWeekDatesMonToSun(iso: string): string[] {
  const d = new Date(`${iso}T12:00:00Z`);
  const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMon = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = addDays(iso, offsetToMon);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
