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
}

export interface Clip {
  id: string;
  songId: string;
  /** Where the clip starts and ends in the original song, in seconds. */
  srcIn: number;
  srcOut: number;
  /** Where the clip starts on the mix's timeline, in seconds. */
  start: number;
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
export function withOnlySong(project: Project, song: Omit<Song, 'id' | 'path'>): Project {
  const id = newId('s');
  const placed: Song = { ...song, id, path: songPath(0, song.name) };
  const clip: Clip = { id: newId('c'), songId: id, srcIn: 0, srcOut: song.duration, start: 0 };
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
