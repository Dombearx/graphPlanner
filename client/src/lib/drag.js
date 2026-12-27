import { useSyncExternalStore } from 'react';

/**
 * Przeciąganie na dni kalendarza oparte na zdarzeniach wskaźnika, a nie na
 * natywnym drag & drop – dzięki temu podgląd wygląda jak chip, który powstanie.
 * Celem jest dowolny element z atrybutem `data-day`. Na dotyku przeciąganie
 * kłóciłoby się z przewijaniem, więc tam projekt dodaje się stuknięciem w panelu dnia.
 */
const THRESHOLD = 5;

let state = { item: null, day: null };
let pointer = { x: 0, y: 0 };
const listeners = new Set();

function set(next) {
  state = next;
  for (const fn of listeners) fn();
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useDrag = () => useSyncExternalStore(subscribe, () => state);

export const placeGhost = (el) => {
  if (el) el.style.transform = `translate(${pointer.x + 12}px, ${pointer.y + 10}px)`;
};

let ghost = null;
export const ghostRef = (el) => {
  ghost = el;
  placeGhost(el);
};

/** item: { name, color, done, fromDay? }, onDrop(day) */
export function startDrag(event, item, onDrop) {
  if (event.button !== 0 || event.pointerType === 'touch') return;
  const start = { x: event.clientX, y: event.clientY };
  let active = false;

  const move = (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (!active) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < THRESHOLD) return;
      active = true;
      document.body.classList.add('is-dragging');
      window.getSelection()?.removeAllRanges();
    }
    const day =
      document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-day]')?.dataset.day ?? null;
    if (state.item !== item || state.day !== day) set({ item, day });
    placeGhost(ghost);
  };

  const finish = (drop) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    if (!active) return;
    document.body.classList.remove('is-dragging');
    const { day } = state;
    set({ item: null, day: null });
    // Puszczenie przycisku generuje jeszcze „click” – nie może otworzyć projektu.
    const swallow = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    if (drop && day && day !== item.fromDay) onDrop(day);
  };
  const up = () => finish(true);
  const cancel = () => finish(false);
  const key = (e) => {
    if (e.key !== 'Escape' || !active) return;
    e.stopPropagation();
    finish(false);
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
}
