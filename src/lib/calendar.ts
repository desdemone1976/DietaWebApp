const MONTHS_SHORT = [
  'gen', 'feb', 'mar', 'apr', 'mag', 'giu',
  'lug', 'ago', 'set', 'ott', 'nov', 'dic',
];

const WEEKDAYS_FULL = [
  'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica',
];

const WEEKDAYS_SHORT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function getDayIndexMondayFirst(d: Date): number {
  const jsDay = d.getDay(); // 0 = Sun ... 6 = Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
  const diff = getDayIndexMondayFirst(copy);
  copy.setDate(copy.getDate() - diff);
  return copy;
}

export function addDays(d: Date, amount: number): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

export interface CalendarDayInfo {
  dateKey: string;
  date: Date;
  dayIndex: number; // 0..6 Mon..Sun
  weekdayFull: string;
  weekdayShort: string;
  dayNumber: number;
  monthShort: string;
  isToday: boolean;
}

export function getWeekCalendarDays(monday: Date): CalendarDayInfo[] {
  const todayKey = toDateKey(new Date());
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const dateKey = toDateKey(date);
    return {
      dateKey,
      date,
      dayIndex: i,
      weekdayFull: WEEKDAYS_FULL[i],
      weekdayShort: WEEKDAYS_SHORT[i],
      dayNumber: date.getDate(),
      monthShort: MONTHS_SHORT[date.getMonth()],
      isToday: dateKey === todayKey,
    };
  });
}

export function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6);
  if (monday.getMonth() === sunday.getMonth()) {
    return `${monday.getDate()}–${sunday.getDate()} ${MONTHS_SHORT[monday.getMonth()]} ${sunday.getFullYear()}`;
  }
  return `${monday.getDate()} ${MONTHS_SHORT[monday.getMonth()]} – ${sunday.getDate()} ${MONTHS_SHORT[sunday.getMonth()]} ${sunday.getFullYear()}`;
}

export function formatFullItalianDate(info: CalendarDayInfo): string {
  return `${info.weekdayFull} ${info.dayNumber} ${info.monthShort} ${info.date.getFullYear()}`;
}

export function extractYouTubeVideoId(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    let candidate: string | null = null;
    if (host === 'youtu.be') {
      candidate = parsed.pathname.slice(1).split('/')[0] ?? null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname.startsWith('/watch')) {
        candidate = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/embed/')) {
        candidate = parsed.pathname.split('/')[2] ?? null;
      } else if (parsed.pathname.startsWith('/shorts/')) {
        candidate = parsed.pathname.split('/')[2] ?? null;
      }
    }
    return candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
