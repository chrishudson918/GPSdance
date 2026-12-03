import { describe, expect, it } from 'vitest';
import {
  censorSelection,
  clipsFrom,
  emptyProject,
  fadePoints,
  followSpeed,
  heardBpm,
  mixLength,
  setBpm,
  setFades,
  setSpeed,
  setVolume,
  splitClip,
  trimEnd,
  trimStart,
  typedSpeed,
  volumeGain,
  withOnlySong,
  type Project,
} from './project';

/** A 100 s song split into three back-to-back pieces: 0-40, 40-70, 70-100. */
function threePieces(): Project {
  let p = withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 100 });
  p = splitClip(p, p.clips[0].id, 40)!.project;
  p = splitClip(p, p.clips[1].id, 70)!.project;
  return p;
}

describe('withOnlySong', () => {
  it('starts a song at 100% speed and full volume', () => {
    const p = withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 100 });
    expect(p.songs[0]).toMatchObject({ speed: 1, volume: 1 });
  });
});

describe('followSpeed', () => {
  it('keeps a time on the same music when the speed changes', () => {
    const before = threePieces();
    const slow = setSpeed(before, before.songs[0].id, 0.5);
    // 0:50 is 10 s into the second piece; at half speed that piece starts at 80, so 100.
    expect(followSpeed(before, slow, 50)).toBe(100);
    expect(followSpeed(slow, setSpeed(slow, slow.songs[0].id, 1), 100)).toBe(50);
  });

  it('measures from where the song first starts, never before 0:00', () => {
    let p = threePieces();
    p = { ...p, clips: p.clips.map((c) => ({ ...c, start: c.start + 10 })) }; // starts at 0:10
    const slow = setSpeed(p, p.songs[0].id, 0.5);
    expect(followSpeed(p, slow, 30)).toBe(50);
    expect(followSpeed(p, slow, 2)).toBe(0);
  });

  it('leaves the time alone when no speed changed', () => {
    const p = threePieces();
    expect(followSpeed(p, setVolume(p, p.songs[0].id, 0.3), 42)).toBe(42);
  });
});

describe('setSpeed', () => {
  it('makes pieces longer at half speed, and later pieces slide so they still touch', () => {
    const before = threePieces();
    const p = setSpeed(before, before.songs[0].id, 0.5);
    expect(p.songs[0].speed).toBe(0.5);
    expect(p.clips.map((c) => c.start)).toEqual([0, 80, 140]);
    expect(mixLength(p)).toBe(200);
  });

  it('measures from where the song first starts, and keeps gaps in step with the speed', () => {
    let p = threePieces();
    p = { ...p, clips: p.clips.map((c, i) => ({ ...c, start: c.start + 10 + i * 5 })) }; // starts 10, 55, 90
    p = setSpeed(p, p.songs[0].id, 2 / 2.5); // 80%
    expect(p.clips.map((c) => +c.start.toFixed(6))).toEqual([10, 66.25, 110]);
  });

  it('rounds to 1% and stays within 50%-100%', () => {
    const p = threePieces();
    const id = p.songs[0].id;
    expect(setSpeed(p, id, 0.333).songs[0].speed).toBe(0.5);
    expect(setSpeed(p, id, 9).songs[0].speed).toBe(1);
    expect(setSpeed(p, id, 0.874).songs[0].speed).toBe(0.87);
  });

  it('keeps fade lengths as heard, capped at half the shorter piece', () => {
    let p = withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 10 });
    p = setFades(p, p.clips[0].id, 2, 4);
    const slow = setSpeed(p, p.songs[0].id, 0.5); // 20 s long
    expect(slow.clips[0]).toMatchObject({ fadeIn: 2, fadeOut: 4 });
    const longer = setFades(slow, slow.clips[0].id, 3, 8);
    const back = setSpeed(longer, longer.songs[0].id, 1); // 10 s long again: fades capped at 5 s
    expect(back.clips[0]).toMatchObject({ fadeIn: 3, fadeOut: 5 });
  });

  it('goes back to the same places when set back to 100%', () => {
    const p = threePieces();
    const id = p.songs[0].id;
    const back = setSpeed(setSpeed(p, id, 0.73), id, 1);
    expect(back.clips.map((c) => +c.start.toFixed(9))).toEqual([0, 40, 70]);
  });
});

describe('editing at a speed', () => {
  // The whole 100 s song at 50%: 200 s on the timeline.
  const slow = () => {
    const p = withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 100 });
    return setSpeed(p, p.songs[0].id, 0.5);
  };

  it('plays song seconds at the speed from a timeline spot', () => {
    const [play] = clipsFrom(slow(), 50);
    expect(play).toMatchObject({ offset: 25, into: 50, length: 150, speed: 0.5 });
  });

  it('splits at the song second under the playhead', () => {
    const p = slow();
    const { project } = splitClip(p, p.clips[0].id, 50)!;
    expect(project.clips.map((c) => [c.srcIn, c.srcOut, c.start])).toEqual([
      [0, 25, 0],
      [25, 100, 50],
    ]);
  });

  it('trims by timeline seconds', () => {
    const p = slow();
    const id = p.clips[0].id;
    expect(trimStart(p, id, 20).clips[0]).toMatchObject({ srcIn: 10, start: 20 });
    expect(trimEnd(p, id, -20).clips[0]).toMatchObject({ srcOut: 90 });
    expect(trimEnd(p, id, 50).clips[0].srcOut).toBe(100); // never past the song's end
  });

  it('censors the song seconds under a time selection', () => {
    const p = censorSelection(slow(), 20, 24, null)!;
    expect(p.songs[0].censors).toMatchObject([{ start: 10, end: 12 }]);
  });

  it('fades over timeline seconds', () => {
    const p = slow();
    const clip = { ...p.clips[0], fadeIn: 4, fadeOut: 0 };
    expect(fadePoints(clip, 0, 0.5)).toEqual([
      [0, 0],
      [4, 1],
      [200, 1],
    ]);
  });
});

describe('typedSpeed', () => {
  it('takes a whole percent from 50 to 100', () => {
    expect(typedSpeed(50)).toBe(0.5);
    expect(typedSpeed(87)).toBe(0.87);
    expect(typedSpeed(99.6)).toBe(1);
    expect(typedSpeed(100)).toBe(1);
  });

  it('goes back to 100% for anything outside 50-100', () => {
    expect(typedSpeed(49)).toBe(1);
    expect(typedSpeed(101)).toBe(1);
    expect(typedSpeed(150)).toBe(1);
    expect(typedSpeed(0)).toBe(1);
    expect(typedSpeed(Number.NaN)).toBe(1);
  });
});

describe('setVolume', () => {
  it('rounds to 1% and stays within 0-100%', () => {
    const p = threePieces();
    const id = p.songs[0].id;
    expect(setVolume(p, id, 0.456).songs[0].volume).toBe(0.46);
    expect(setVolume(p, id, 1.4).songs[0].volume).toBe(1);
    expect(setVolume(p, id, -1).songs[0].volume).toBe(0);
  });

  it('leaves the clips alone', () => {
    const p = threePieces();
    expect(setVolume(p, p.songs[0].id, 0.5).clips).toBe(p.clips);
  });

  it('hears the slider squared', () => {
    expect(volumeGain(1)).toBe(1);
    expect(volumeGain(0.5)).toBe(0.25);
    expect(volumeGain(0)).toBe(0);
  });
});

describe('BPM (piece 4)', () => {
  it("starts with no BPM, then the found BPM becomes the song's and the project's", () => {
    const p = withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 100 });
    expect(p.bpm).toBeNull();
    expect(p.songs[0].bpm).toBeNull();
    expect(heardBpm(p)).toBeNull();
    const found = setBpm(p, p.songs[0].id, 120);
    expect(found.bpm).toBe(120);
    expect(found.songs[0].bpm).toBe(120);
  });

  it('puts the grid at the BPM heard: 120 at 80% is 96', () => {
    let p = withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 100 });
    p = setBpm(p, p.songs[0].id, 120);
    expect(heardBpm(p)).toBe(120);
    p = setSpeed(p, p.songs[0].id, 0.8);
    expect(heardBpm(p)).toBeCloseTo(96);
    expect(p.songs[0].bpm).toBe(120); // the song's own BPM doesn't change with Speed
  });

  it('clears the BPM when a new song replaces the old one', () => {
    let p = withOnlySong(emptyProject(), { name: 'A.mp3', driveId: 'd', duration: 100 });
    p = setBpm(p, p.songs[0].id, 120);
    p = withOnlySong(p, { name: 'B.mp3', driveId: 'e', duration: 90 });
    expect(p.bpm).toBeNull();
  });
});
