import { useMemo } from 'react';

/** Wszystkie tagi użyte w projektach lub zadaniach, alfabetycznie. */
export const collectTags = (items) =>
  [...new Set(items.flatMap((item) => item.tags))].sort((a, b) => a.localeCompare(b, 'pl'));

/**
 * Filtr po tagach: element przechodzi, gdy ma choć jeden z wybranych.
 * Wybrany tag, którego nikt już nie używa, jest pomijany – inaczej zapamiętany
 * filtr ukrywałby wszystko, a nie byłoby czego odkliknąć.
 */
export function useTagFilter(items, [selected, setSelected]) {
  return useMemo(() => {
    const available = collectTags(items);
    const active = available.filter((tag) => selected.includes(tag));
    return {
      available,
      active,
      matches: (item) => active.length === 0 || item.tags.some((tag) => active.includes(tag)),
      toggle: (tag) =>
        setSelected(active.includes(tag) ? active.filter((t) => t !== tag) : [...active, tag]),
      clear: () => setSelected([]),
    };
  }, [items, selected, setSelected]);
}
