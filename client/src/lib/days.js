/**
 * Dni jako klucze „RRRR-MM-DD” w czasie lokalnym przeglądarki. Wszystkie
 * przeliczenia idą przez południe, żeby zmiana czasu nie gubiła ani nie dublowała dnia.
 */
const pad = (n) => String(n).padStart(2, '0');

export const toKey = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function toDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export const todayKey = () => toKey(new Date());

export function addDays(key, count) {
  const date = toDate(key);
  date.setDate(date.getDate() + count);
  return toKey(date);
}

export function addMonths(monthKey, count) {
  const [y, m] = monthKey.split('-').map(Number);
  return toKey(new Date(y, m - 1 + count, 1, 12)).slice(0, 7);
}

/** Pełne tygodnie (od poniedziałku) obejmujące miesiąc „RRRR-MM”. */
export function monthDays(monthKey) {
  const first = `${monthKey}-01`;
  const lead = (toDate(first).getDay() + 6) % 7;
  const [y, m] = monthKey.split('-').map(Number);
  const length = new Date(y, m, 0, 12).getDate();
  const cells = Math.ceil((lead + length) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => addDays(first, i - lead));
}

export const WEEKDAYS = ['pon', 'wt', 'śr', 'czw', 'pt', 'sob', 'ndz'];

const format = (options) => {
  const formatter = new Intl.DateTimeFormat('pl-PL', options);
  return (key) => formatter.format(toDate(key));
};
export const formatWeekday = format({ weekday: 'long' });
export const formatDay = format({ day: 'numeric', month: 'long' });
export const formatFull = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const monthName = new Intl.DateTimeFormat('pl-PL', { month: 'long' });
export function formatMonth(monthKey) {
  const name = monthName.format(toDate(`${monthKey}-01`));
  return name[0].toUpperCase() + name.slice(1);
}

const relative = new Intl.RelativeTimeFormat('pl-PL', { numeric: 'auto' });
/** „dzisiaj”, „wczoraj”, „3 dni temu”, „2 miesiące temu” */
export function formatRelative(key, today) {
  const diff = Math.round((toDate(key) - toDate(today)) / 86400000);
  const abs = Math.abs(diff);
  if (abs < 14) return relative.format(diff, 'day');
  if (abs < 60) return relative.format(Math.round(diff / 7), 'week');
  return relative.format(Math.round(diff / 30), 'month');
}

/** Polska liczba mnoga: plural(4, 'zadanie', 'zadania', 'zadań') → „4 zadania” */
export function plural(n, one, few, many) {
  const d = n % 10;
  const h = n % 100;
  const word = n === 1 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  return `${n} ${word}`;
}

/** Jednozdaniowa odpowiedź na „ile mi tu zostało”. */
export function remainingLabel({ nodeCount, done }) {
  if (nodeCount === 0) return 'bez zadań';
  if (done === nodeCount) return 'wszystko gotowe';
  return `zostało ${plural(nodeCount - done, 'zadanie', 'zadania', 'zadań')}`;
}
