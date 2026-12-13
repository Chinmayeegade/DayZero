export const MIN_PER_DAY = 1440;
export const SIM_DAYS = 30;

export function hhmm(min: number): string {
  const m = ((min % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const ap = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm.toString().padStart(2, "0")} ${ap}`;
}

export const hm = (h: number, m = 0) => h * 60 + m;

export function dateForDay(startDate: string, day: number): Date {
  const d = new Date(`${startDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + day - 1);
  return d;
}

/** 0 = Sunday … 6 = Saturday */
export const weekday = (startDate: string, day: number) => dateForDay(startDate, day).getUTCDay();
export const isWeekend = (startDate: string, day: number) => [0, 6].includes(weekday(startDate, day));

export function dayLabel(startDate: string, day: number): string {
  return dateForDay(startDate, day).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
}

export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
