// The project: what the Editor edits and what a .gpsmix file stores as project.json.
//
// Edits are non-destructive (docs/VISION.md): a song's audio is never changed. The timeline is a
// list of clips, each one a part of a song (srcIn..srcOut, in seconds of the original song) placed
// at a time on the mix (start). Trimming changes srcIn/srcOut, splitting makes two clips, and so on.
//
// Built for many songs from the start (docs/design/build-plan.md): step 1 of the build shows one
// song, but the file already holds a list of songs and clips so step 2 adds to the screen only.
//
// Fields are added piece by piece while step 1 is built (fades, speed, volume, BPM, censored
// words...). The format is fixed once projects are first saved to Drive (piece 5).

export interface Song {
  id: string;
  /** The song's file name as it was in Drive. */
  name: string;
  /** The Drive file it came from (the original stays untouched there). */
  driveId: string;
  /** Where the song's copy is kept inside the .gpsmix zip. */
  path: string;
  /** Length of the original song, in seconds. */
  duration: number;
  /**
   * Censored stretches (decided 2026-12-03): each plays backward. In seconds of the original song,
   * so a censor stays on its word when a clip is moved, trimmed or split. Sorted, never overlapping.
   */
  censors: Censor[];
}

export interface Censor {
  id: string;
  start: number;
  end: number;
}

export interface Clip {
  id: string;
  songId: string;
  /** Where the clip starts and ends in the original song, in seconds. */
  srcIn: number;
  srcOut: number;
  /** Where the clip starts on the mix's timeline, in seconds. */
  start: number;
  /** Fade-in and fade-out lengths, in seconds (0 = none). Each is at most half the clip. */
  fadeIn: number;
  fadeOut: number;
}

export interface Project {
  title: string;
  songs: Song[];
  clips: Clip[];
}

export function emptyProject(): Project {
  return { title: 'Untitled mix', songs: [], clips: [] };
}

let counter = 0;
/** A short ID that's unique within a project (time-based, so IDs from different sessions don't clash). */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1296;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}`;
}

/** File name without its extension, for titles: "Run It Back.mp3" → "Run It Back". */
export function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

/** A safe path inside the zip for a song file name. */
export function songPath(index: number, name: string): string {
  return `audio/${index + 1}-${name.replace(/[^\w.\- ]+/g, '_')}`;
}

/**
 * Step 1 of the build is one song per project: the new song replaces any song already there.
 * The whole song goes on the timeline at 0:00 as one clip.
 */
export function withOnlySong(project: Project, song: Omit<Song, 'id' | 'path' | 'censors'>): Project {
  const id = newId('s');
  const placed: Song = { ...song, id, path: songPath(0, song.name), censors: [] };
  const clip: Clip = { id: newId('c'), songId: id, srcIn: 0, srcOut: song.duration, start: 0, fadeIn: 0, fadeOut: 0 };
  const untitled = project.songs.length === 0 || project.title === baseName(project.songs[0].name);
  return {
    ...project,
    title: untitled ? baseName(song.name) : project.title,
    songs: [placed],
    clips: [clip],
  };
}

export const clipLength = (clip: Clip): number => clip.srcOut - clip.srcIn;
export const clipEnd = (clip: Clip): number => clip.start + clipLength(clip);

/** Where the mix ends: the end of its last clip. */
export function mixLength(project: Project): number {
  return project.clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0);
}

/** One clip's playback from a given mix time: where in the song to start and for how long. */
export interface ClipPlay {
  clip: Clip;
  /** Seconds from "now" (the play position) until this clip should start; 0 if it's already playing. */
  delay: number;
  /** Where to start in the original song, in seconds. */
  offset: number;
  /** How many seconds of the song to play. */
  length: number;
}

/** Which clips are heard when playing from `from` (a mix time), and how. Clips already over are left out. */
export function clipsFrom(project: Project, from: number): ClipPlay[] {
  const plays: ClipPlay[] = [];
  for (const clip of project.clips) {
    const end = clipEnd(clip);
    if (end <= from) continue;
    const into = Math.max(0, from - clip.start);
    plays.push({ clip, delay: Math.max(0, clip.start - from), offset: clip.srcIn + into, length: end - clip.start - into });
  }
  return plays.sort((a, b) => a.delay - b.delay);
}

// ---------- Edits ----------
// Each edit returns a new project and leaves the old one as it was, so undo can keep old projects
// as they are. Drags pass the project as it was when the drag began plus how far the mouse moved,
// so a drag never adds up rounding errors.

/** The shortest a clip can be trimmed or split to, in seconds. */
export const MIN_CLIP = 0.1;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** Fades are set in tenths of a second, like the mockup. */
const tenths = (v: number) => Math.round(v * 10) / 10;

export function findClip(project: Project, clipId: string): Clip | undefined {
  return project.clips.find((c) => c.id === clipId);
}

/** Keeps each fade within half the clip (after a trim or split made the clip shorter). */
function fitFades(clip: Clip): Clip {
  const half = clipLength(clip) / 2;
  return { ...clip, fadeIn: Math.min(clip.fadeIn, half), fadeOut: Math.min(clip.fadeOut, half) };
}

function replaceClip(project: Project, clipId: string, change: (clip: Clip) => Clip): Project {
  return { ...project, clips: project.clips.map((c) => (c.id === clipId ? fitFades(change(c)) : c)) };
}

/** Drag the clip's left edge by `by` seconds: the start of the song part moves, its end stays put. */
export function trimStart(project: Project, clipId: string, by: number): Project {
  return replaceClip(project, clipId, (c) => {
    const d = clamp(by, Math.max(-c.srcIn, -c.start), clipLength(c) - MIN_CLIP);
    return { ...c, srcIn: c.srcIn + d, start: c.start + d };
  });
}

/** Drag the clip's right edge by `by` seconds (not past the end of the song). */
export function trimEnd(project: Project, clipId: string, by: number): Project {
  return replaceClip(project, clipId, (c) => {
    const duration = project.songs.find((s) => s.id === c.songId)?.duration ?? c.srcOut;
    return { ...c, srcOut: clamp(c.srcOut + by, c.srcIn + MIN_CLIP, duration) };
  });
}

/** Drag the whole clip along the timeline by `by` seconds (not before 0:00). */
export function moveClip(project: Project, clipId: string, by: number): Project {
  return replaceClip(project, clipId, (c) => ({ ...c, start: Math.max(0, c.start + by) }));
}

/** Sets the fade lengths, rounded to tenths of a second and kept within half the clip each. */
export function setFades(project: Project, clipId: string, fadeIn: number, fadeOut: number): Project {
  return replaceClip(project, clipId, (c) => {
    const half = Math.floor((clipLength(c) / 2) * 10) / 10; // in tenths too, rounded down to stay within half
    return { ...c, fadeIn: clamp(tenths(fadeIn), 0, half), fadeOut: clamp(tenths(fadeOut), 0, half) };
  });
}

/**
 * Cuts a clip in two at mix time `at`. The first piece keeps the fade-in, the second the fade-out.
 * Returns null when `at` isn't inside the clip (with at least MIN_CLIP on each side).
 */
export function splitClip(project: Project, clipId: string, at: number): { project: Project; secondId: string } | null {
  const c = findClip(project, clipId);
  if (!c || at < c.start + MIN_CLIP || at > clipEnd(c) - MIN_CLIP) return null;
  const cut = c.srcIn + (at - c.start);
  const first = fitFades({ ...c, srcOut: cut, fadeOut: 0 });
  const second = fitFades({ ...c, id: newId('c'), srcIn: cut, start: at, fadeIn: 0 });
  const clips = project.clips.flatMap((x) => (x.id === clipId ? [first, second] : [x]));
  return { project: { ...project, clips }, secondId: second.id };
}

export function deleteClip(project: Project, clipId: string): Project {
  return { ...project, clips: project.clips.filter((c) => c.id !== clipId) };
}

/** The clip under the playhead, if exactly one is (so Split knows what to cut with nothing picked). */
export function clipAt(project: Project, at: number): Clip | undefined {
  const under = project.clips.filter((c) => at > c.start && at < clipEnd(c));
  return under.length === 1 ? under[0] : undefined;
}

/**
 * How loud a clip plays over time, for its fades: points (seconds from where playback starts in the
 * clip, gain 0..1) joined by straight lines. `into` = how far into the clip playback starts.
 * Straight-line fades for now; the shape is judged by ear later (docs/LESSONS.md: Claude can't hear).
 */
export function fadePoints(clip: Clip, into: number): [number, number][] {
  const length = clipLength(clip);
  const gain = (x: number) =>
    Math.min(1, clip.fadeIn > 0 ? x / clip.fadeIn : 1, clip.fadeOut > 0 ? (length - x) / clip.fadeOut : 1);
  const xs = [into, clip.fadeIn, length - clip.fadeOut, length].filter((x) => x >= into && x <= length);
  return [...new Set(xs)].sort((a, b) => a - b).map((x) => [x - into, Math.max(0, gain(x))]);
}

// ---------- Censor (a stretch of the song played backward) ----------

/** The shortest censor, in seconds. */
export const MIN_CENSOR = 0.05;

function replaceSong(project: Project, songId: string, change: (song: Song) => Song): Project {
  return { ...project, songs: project.songs.map((x) => (x.id === songId ? change(x) : x)) };
}

/** Adds a censored stretch (song seconds); censors it overlaps or touches join it into one. */
export function addCensor(project: Project, songId: string, start: number, end: number): Project {
  return replaceSong(project, songId, (song) => {
    const merged = { id: newId('x'), start: clamp(start, 0, song.duration), end: clamp(end, 0, song.duration) };
    if (merged.end - merged.start < MIN_CENSOR) return song;
    const kept: Censor[] = [];
    for (const c of song.censors) {
      if (c.end < merged.start || c.start > merged.end) kept.push(c);
      else {
        merged.start = Math.min(merged.start, c.start);
        merged.end = Math.max(merged.end, c.end);
      }
    }
    return { ...song, censors: [...kept, merged].sort((a, b) => a.start - b.start) };
  });
}

/**
 * Censors a time selection (mix seconds) on the clips under it: the picked clip, or with none
 * picked, every clip the selection covers. Null when the selection covers no clip.
 */
export function censorSelection(project: Project, from: number, to: number, clipId: string | null): Project | null {
  const under = project.clips.filter(
    (c) => (clipId === null || c.id === clipId) && Math.min(to, clipEnd(c)) - Math.max(from, c.start) >= MIN_CENSOR,
  );
  if (under.length === 0) return null;
  return under.reduce((p, c) => {
    const a = Math.max(from, c.start) - c.start + c.srcIn;
    const b = Math.min(to, clipEnd(c)) - c.start + c.srcIn;
    return addCensor(p, c.songId, a, b);
  }, project);
}

export function removeCensor(project: Project, songId: string, censorId: string): Project {
  return replaceSong(project, songId, (song) => ({ ...song, censors: song.censors.filter((c) => c.id !== censorId) }));
}

/** Drags a censor's start or end edge by `by` seconds: never past its neighbors or the song's ends. */
export function resizeCensor(project: Project, songId: string, censorId: string, edge: 'start' | 'end', by: number): Project {
  return replaceSong(project, songId, (song) => {
    const i = song.censors.findIndex((c) => c.id === censorId);
    if (i < 0) return song;
    const c = song.censors[i];
    const before = song.censors[i - 1]?.end ?? 0;
    const after = song.censors[i + 1]?.start ?? song.duration;
    const next =
      edge === 'start'
        ? { ...c, start: clamp(c.start + by, before, c.end - MIN_CENSOR) }
        : { ...c, end: clamp(c.end + by, c.start + MIN_CENSOR, after) };
    return { ...song, censors: song.censors.map((x) => (x.id === censorId ? next : x)) };
  });
}

/** One stretch of a song to play: forward, or backward when it lies inside a censor. */
export interface Piece {
  /** Song seconds. */
  from: number;
  to: number;
  /** The censor it lies in (played backward), or null. */
  censor: Censor | null;
}

/** Cuts song time from..to into forward and backward (censored) pieces, in order. */
export function censorPieces(from: number, to: number, censors: Censor[]): Piece[] {
  const pieces: Piece[] = [];
  let t = from;
  for (const c of censors) {
    if (c.end <= t || c.start >= to) continue;
    if (c.start > t) pieces.push({ from: t, to: c.start, censor: null });
    const end = Math.min(c.end, to);
    pieces.push({ from: Math.max(t, c.start), to: end, censor: c });
    t = end;
  }
  if (t < to) pieces.push({ from: t, to, censor: null });
  return pieces;
}
