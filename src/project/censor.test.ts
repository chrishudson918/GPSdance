import { describe, expect, it } from 'vitest';
import { addCensor, censorPieces, censorSelection, emptyProject, moveClip, removeCensor, resizeCensor, withOnlySong, type Project } from './project';

const base = (): Project => withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 100 });
const ranges = (p: Project) => p.songs[0].censors.map((c) => [c.start, c.end]);

describe('addCensor', () => {
  it('adds a stretch, and joins ones that overlap or touch', () => {
    let p = base();
    const id = p.songs[0].id;
    p = addCensor(p, id, 30, 32);
    p = addCensor(p, id, 10, 11);
    expect(ranges(p)).toEqual([[10, 11], [30, 32]]);
    p = addCensor(p, id, 31, 35);
    expect(ranges(p)).toEqual([[10, 11], [30, 35]]);
    p = addCensor(p, id, 11, 30);
    expect(ranges(p)).toEqual([[10, 35]]);
  });
  it('ignores a stretch that is too short', () => {
    const p = base();
    expect(addCensor(p, p.songs[0].id, 5, 5.01).songs[0].censors).toEqual([]);
  });
});

describe('censorSelection', () => {
  it('turns mix time into song time, so the censor stays on its word when the clip moves', () => {
    let p = base();
    p = moveClip(p, p.clips[0].id, 10); // the song now starts at 0:10 on the mix
    p = censorSelection(p, 40, 42, null)!;
    expect(ranges(p)).toEqual([[30, 32]]);
  });
  it('only censors what the selection covers of the song', () => {
    const p = censorSelection(base(), 98, 120, null)!;
    expect(ranges(p)).toEqual([[98, 100]]);
  });
  it('is null when no clip is under the selection', () => {
    expect(censorSelection(base(), 150, 160, null)).toBeNull();
  });
});

describe('resizeCensor / removeCensor', () => {
  it('drags an edge, never past a neighbor', () => {
    let p = base();
    const id = p.songs[0].id;
    p = addCensor(addCensor(p, id, 10, 12), id, 20, 22);
    const [first, second] = p.songs[0].censors;
    expect(ranges(resizeCensor(p, id, first.id, 'end', 3))).toEqual([[10, 15], [20, 22]]);
    expect(ranges(resizeCensor(p, id, first.id, 'end', 30))).toEqual([[10, 20], [20, 22]]);
    expect(ranges(resizeCensor(p, id, second.id, 'start', 5))).toEqual([[10, 12], [21.95, 22]]);
    expect(ranges(removeCensor(p, id, first.id))).toEqual([[20, 22]]);
  });
});

describe('censorPieces', () => {
  const c = { id: 'x', start: 30, end: 32 };
  it('cuts playback into forward and backward pieces', () => {
    expect(censorPieces(20, 40, [c])).toEqual([
      { from: 20, to: 30, censor: null },
      { from: 30, to: 32, censor: c },
      { from: 32, to: 40, censor: null },
    ]);
  });
  it('starts inside a censor', () => {
    expect(censorPieces(31, 40, [c])).toEqual([
      { from: 31, to: 32, censor: c },
      { from: 32, to: 40, censor: null },
    ]);
  });
  it('no censors: one forward piece', () => {
    expect(censorPieces(0, 10, [])).toEqual([{ from: 0, to: 10, censor: null }]);
  });
});
