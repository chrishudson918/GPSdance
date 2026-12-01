import { describe, expect, it } from 'vitest';
import { finishDrag, preview, record, redo, startHistory, undo } from './history';

describe('history', () => {
  it('undoes and redoes edits in order', () => {
    let h = startHistory('a');
    h = record(h, 'b');
    h = record(h, 'c');
    h = undo(h);
    expect(h.present).toBe('b');
    h = undo(h);
    expect(h.present).toBe('a');
    h = undo(h); // nothing left: stays put
    expect(h.present).toBe('a');
    h = redo(h);
    h = redo(h);
    expect(h.present).toBe('c');
    expect(redo(h)).toBe(h);
  });

  it('a new edit clears what could be redone', () => {
    let h = record(record(startHistory('a'), 'b'), 'c');
    h = record(undo(h), 'x');
    expect(h.present).toBe('x');
    expect(h.future).toEqual([]);
    expect(undo(h).present).toBe('b');
  });

  it('a whole drag is one undo step', () => {
    let h = record(startHistory('a'), 'b');
    const before = h.present;
    h = preview(h, 'b1');
    h = preview(h, 'b2');
    h = finishDrag(h, before);
    expect(h.present).toBe('b2');
    expect(undo(h).present).toBe('b');
    expect(undo(undo(h)).present).toBe('a');
  });

  it('a drag that changed nothing adds no step', () => {
    const h = record(startHistory('a'), 'b');
    expect(finishDrag(h, h.present)).toBe(h);
  });
});
