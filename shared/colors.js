/** Paleta projektów. Kolor jest głównym znakiem rozpoznawczym projektu w kalendarzu. */
export const PROJECT_COLORS = [
  '#f2784b', '#e9b23c', '#8fbf4d', '#35b58a', '#2fb3c4',
  '#4c93f0', '#8b7cf0', '#c46be0', '#ea6a9e', '#9a8f80',
];

export const isProjectColor = (value) => PROJECT_COLORS.includes(value);

/** Najrzadziej używany kolor, żeby nowe projekty odróżniały się od istniejących. */
export function pickColor(used) {
  const counts = new Map(PROJECT_COLORS.map((c) => [c, 0]));
  for (const c of used) if (counts.has(c)) counts.set(c, counts.get(c) + 1);
  return PROJECT_COLORS.reduce((best, c) => (counts.get(c) < counts.get(best) ? c : best));
}
