import { describe, expect, it } from 'vitest';
import { clipsFrom, emptyProject, mixLength, withOnlySong, type Project } from './project';

const song = (name: string, duration: number) => ({ name, driveId: 'drive-' + name, duration });

describe('withOnlySong', () => {
  it('puts the whole song on the timeline at 0:00 and names the project after it', () => {
    const p = withOnlySong(emptyProject(), song('Run It Back.mp3', 188));
    expect(p.title).toBe('Run It Back');
    expect(p.songs).toHaveLength(1);
    expect(p.songs[0].path).toBe('audio/1-Run It Back.mp3');
    expect(p.clips).toEqual([{ id: expect.any(String), songId: p.songs[0].id, srcIn: 0, srcOut: 188, start: 0 }]);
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
    songs: [],
    clips: [
      { id: 'a', songId: 's', srcIn: 10, srcOut: 40, start: 0 },
      { id: 'b', songId: 's', srcIn: 60, srcOut: 80, start: 30 },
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
