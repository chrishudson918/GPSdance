// Undo/redo: unlimited while editing (docs/REQUIREMENTS.md §2). Edits never change a project in
// place (src/project/project.ts), so keeping every earlier project costs only a few small objects.

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export function startHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** One finished edit: it can be undone, and it clears whatever could be redone. */
export function record<T>(h: History<T>, next: T): History<T> {
  if (next === h.present) return h;
  return { past: [...h.past, h.present], present: next, future: [] };
}

/** Shows a change without adding an undo step yet (while dragging, see finishDrag). */
export function preview<T>(h: History<T>, next: T): History<T> {
  return { ...h, present: next };
}

/** Ends a drag: the whole drag becomes one undo step back to `before` (none if nothing changed). */
export function finishDrag<T>(h: History<T>, before: T): History<T> {
  if (h.present === before) return h;
  return { past: [...h.past, before], present: h.present, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  const previous = h.past[h.past.length - 1];
  if (previous === undefined) return h;
  return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...rest] = h.future;
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: rest };
}

/**
 * Changes every project in the history the same way, past and future too: for facts that aren't
 * edits, like a song's BPM found after it opened, so undo never takes them away.
 */
export function changeAll<T>(h: History<T>, change: (state: T) => T): History<T> {
  return { past: h.past.map(change), present: change(h.present), future: h.future.map(change) };
}
