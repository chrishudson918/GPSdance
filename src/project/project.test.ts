import { describe, expect, it } from 'vitest';
import {
  clipAt,
  clipsFrom,
  deleteClip,
  emptyProject,
  fadePoints,
  mixLength,
  moveClip,
  setFades,
  splitClip,
  trimEnd,
  trimStart,
  withOnlySong,
  type Clip,
  type Project,
} from './project';

const song = (name: string, duration: number) => ({ name, driveId: 'drive-' + name, duration });

describe('withOnlySong', () => {
  it('puts the whole song on the timeline at 0:00 and names the project after it', () => {
    const p = withOnlySong(emptyProject(), song('Run It Back.mp3', 188));
    expect(p.title).toBe('Run It Back');
    expect(p.songs).toHaveLength(1);
    expect(p.songs[0].path).toBe('audio/1-Run It Back.mp3');
    expect(p.clips).toEqual([
      { id: expect.any(String), songId: p.songs[0].id, srcIn: 0, srcOut: 188, start: 0, fadeIn: 0, fadeOut: 0 },
    ]);
    expect(mixLength(p)).toBe(188);
  });

  it('replaces the song, and keeps a title the user typed', () => {
    const first = withOnlySong(emptyProject(), song('A.mp3', 100));
    expect(withOnlySong(first, song('B.mp3', 50)).title).toBe('B');
    const renamed = { ...first, title: 'Spring Showcase' };
    const second = withOnlySong(renamed, song('B.mp3', 50));
    expect(second.title).toBe('Spring Showcase');
    expect(second.songs.map((s) => s.name)).toEqual(['B.mp3']);
    expect(second.clips).toHaveLength(1);
  });
});

describe('clipsFrom', () => {
  const p: Project = {
    title: 't',
    bpm: null,
    songs: [],
    clips: [
      { id: 'a', songId: 's', srcIn: 10, srcOut: 40, start: 0, fadeIn: 0, fadeOut: 0 },
      { id: 'b', songId: 's', srcIn: 60, srcOut: 80, start: 30, fadeIn: 0, fadeOut: 0 },
    ],
  };

  it('plays every clip from the start', () => {
    expect(clipsFrom(p, 0).map(({ clip, delay, offset, length }) => [clip.id, delay, offset, length])).toEqual([
      ['a', 0, 10, 30],
      ['b', 30, 60, 20],
    ]);
  });

  it('starts partway into a clip and skips clips already over', () => {
    expect(clipsFrom(p, 35).map(({ clip, delay, offset, length }) => [clip.id, delay, offset, length])).toEqual([
      ['b', 0, 65, 15],
    ]);
    expect(clipsFrom(p, 50)).toEqual([]);
  });
});

describe('edits', () => {
  // A 100 s song; the clip uses 20..60 of it, placed at 5 s on the mix.
  const clip: Clip = { id: 'c', songId: 's', srcIn: 20, srcOut: 60, start: 5, fadeIn: 4, fadeOut: 6 };
  const p: Project = {
    title: 't',
    bpm: null,
    songs: [{ id: 's', name: 'S', driveId: 'd', path: 'x', duration: 100, censors: [], speed: 1, volume: 1, bpm: null }],
    clips: [clip],
  };
  const only = (x: Project) => x.clips[0];

  it('trims the start without moving the end', () => {
    expect(only(trimStart(p, 'c', 10))).toMatchObject({ srcIn: 30, start: 15, srcOut: 60 });
    // Not before 0:00 on the mix (start 5) nor before the song's start (srcIn 20).
    expect(only(trimStart(p, 'c', -50))).toMatchObject({ srcIn: 15, start: 0 });
    // Never shorter than MIN_CLIP; the fades shrink to fit within half the clip.
    const tiny = only(trimStart(p, 'c', 100));
    expect(tiny.srcIn).toBeCloseTo(59.9);
    expect(tiny.fadeIn).toBeCloseTo(0.05);
    expect(tiny.fadeOut).toBeCloseTo(0.05);
  });

  it('trims the end, not past the end of the song', () => {
    expect(only(trimEnd(p, 'c', -10)).srcOut).toBe(50);
    expect(only(trimEnd(p, 'c', 500)).srcOut).toBe(100);
  });

  it('moves a clip, not before 0:00', () => {
    expect(only(moveClip(p, 'c', 3)).start).toBe(8);
    expect(only(moveClip(p, 'c', -30)).start).toBe(0);
  });

  it('sets fades in tenths, each at most half the clip', () => {
    expect(only(setFades(p, 'c', 2.345, 30))).toMatchObject({ fadeIn: 2.3, fadeOut: 20 });
    expect(only(setFades(p, 'c', -1, 0))).toMatchObject({ fadeIn: 0, fadeOut: 0 });
    // A clip 59.96 s long: the cap is 29.9, not 29.98.
    const odd = { ...p, clips: [{ ...clip, srcOut: clip.srcIn + 59.96 }] };
    expect(only(setFades(odd, 'c', 0, 999)).fadeOut).toBe(29.9);
  });

  it('splits at the playhead: the first piece keeps the fade-in, the second the fade-out', () => {
    const result = splitClip(p, 'c', 15)!;
    const [a, b] = result.project.clips;
    expect(a).toMatchObject({ id: 'c', srcIn: 20, srcOut: 30, start: 5, fadeIn: 4, fadeOut: 0 });
    expect(b).toMatchObject({ id: result.secondId, srcIn: 30, srcOut: 60, start: 15, fadeIn: 0, fadeOut: 6 });
    expect(splitClip(p, 'c', 2)).toBeNull(); // not inside the clip
  });

  it('deletes a clip and finds the clip under the playhead', () => {
    expect(deleteClip(p, 'c').clips).toEqual([]);
    expect(clipAt(p, 10)?.id).toBe('c');
    expect(clipAt(p, 50)).toBeUndefined();
  });

  it('leaves the original project unchanged', () => {
    trimStart(p, 'c', 10);
    splitClip(p, 'c', 15);
    expect(p.clips).toEqual([clip]);
  });
});

describe('fadePoints', () => {
  const clip: Clip = { id: 'c', songId: 's', srcIn: 0, srcOut: 40, start: 0, fadeIn: 4, fadeOut: 10 };

  it('rises over the fade-in and falls over the fade-out', () => {
    expect(fadePoints(clip, 0, 1)).toEqual([
      [0, 0],
      [4, 1],
      [30, 1],
      [40, 0],
    ]);
  });

  it('starts partway through a fade when playback starts inside it', () => {
    expect(fadePoints(clip, 2, 1)).toEqual([
      [0, 0.5],
      [2, 1],
      [28, 1],
      [38, 0],
    ]);
    expect(fadePoints(clip, 35, 1)).toEqual([
      [0, 0.5],
      [5, 0],
    ]);
  });

  it('is a flat line with no fades', () => {
    expect(fadePoints({ ...clip, fadeIn: 0, fadeOut: 0 }, 0, 1)).toEqual([
      [0, 1],
      [40, 1],
    ]);
  });
});
