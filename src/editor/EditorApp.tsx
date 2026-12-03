// The Editor (docs/design/editor.md, option A), being built in pieces (docs/design/build-plan.md).
// Piece 1: sign in with Google, pick a song from Drive, see its waveform, play it, move the playhead.
// Piece 2: pick a clip; trim, move, split, delete; fades; unlimited undo/redo.
// After piece 2 (2026-12-02): the transport bar, time selection + loop, REAPER-style fade handles.
// Censor (2026-12-02): select time, click Censor (C) and that stretch plays backward.
// Piece 3 (2026-12-02): Volume and Speed (same pitch) sliders in each song's row header, plus a
// level meter and Mute / Solo (listening only) on its right.
// Piece 4 (2026-12-02): the BPM is found when a song opens and becomes the project's grid (measure
// 1 at 0:00, 4/4, following Speed); measures in the ruler and clock; Snap and the grid size in the
// toolbar; a click track by the clock (listening only).
// Zoom (2026-12-02): Zoom out / Zoom in / Fit selection in the toolbar; the wheel zooms (Timeline.tsx).

import { useCallback, useEffect, useRef, useState } from 'react';
import { findBpm } from '../audio/bpm';
import { glideSpeed, type TimeRange } from '../audio/loop';
import { computePeaks, type Peaks } from '../audio/peaks';
import { CLICK_VOLUME, decodeSong, Playback } from '../audio/playback';
import { downloadFile, DriveError, loadGoogle, pickFile, signIn, signOut, type Session } from '../google/google';
import { beatLength, formatPlace, GRID_SIZES, gridPlace, gridStep, snapToGrid, type GridSize } from '../project/grid';
import {
  censorSelection,
  clipAt,
  deleteClip,
  emptyProject,
  endIn,
  findClip,
  followSpeed,
  heardBpm,
  mixLength,
  moveClip,
  removeCensor,
  resizeCensor,
  setBpm,
  setFades,
  setSpeed,
  setVolume,
  speedOf,
  splitClip,
  trimEnd,
  trimStart,
  withOnlySong,
  type Clip,
  type Project,
} from '../project/project';
import BpmDialog from './BpmDialog';
import FadeDialog from './FadeDialog';
import { changeAll, finishDrag, preview, record, redo, startHistory, undo, type History } from './history';
import { Icon } from './icons';
import type { BpmStatus, SongEdits } from './SongHead';
import Timeline, { HEAD_WIDTH, type DragKind, type TimelineControls } from './Timeline';
import Transport from './Transport';
import { MAX_ZOOM, MIN_ROW_HEIGHT, MIN_ZOOM, ZOOM_STEP } from './zoom';

/** What's held for each song while it's open: its file (for saving later), audio and waveform. */
interface LoadedSong {
  bytes: Uint8Array;
  audio: AudioBuffer;
  peaks: Peaks;
}

function errorText(err: unknown): string {
  if (err instanceof DriveError && err.status === 401) return 'Your Google sign-in has run out (it lasts an hour). Sign in again.';
  if (err instanceof DriveError && err.status === 404) return "That file isn't in Drive anymore, or this account can't open it.";
  if (err instanceof Error && err.name === 'EncodingError') return "That file couldn't be read as audio. Try an MP3, M4A or WAV.";
  return err instanceof Error ? err.message : String(err);
}

/**
 * A drag turned into an edit, measured from the project as it was when the drag began. `snap` puts a
 * time on the grid when Snap is on (piece 4): moving lands the piece's left edge on a line, trimming
 * lands the dragged edge on one. Fades and censors don't snap.
 */
function applyDrag(
  before: Project,
  kind: DragKind,
  clipId: string,
  by: number,
  censorId: string | null,
  snap: (seconds: number) => number,
): Project {
  const clip = findClip(before, clipId);
  if (!clip) return before;
  const end = endIn(before, clip);
  switch (kind) {
    case 'censorStart':
    case 'censorEnd':
      return censorId ? resizeCensor(before, clip.songId, censorId, kind === 'censorStart' ? 'start' : 'end', by) : before;
    case 'move':
      return moveClip(before, clipId, snap(clip.start + by) - clip.start);
    case 'trimStart':
      return trimStart(before, clipId, snap(clip.start + by) - clip.start);
    case 'trimEnd':
      return trimEnd(before, clipId, snap(end + by) - end);
    case 'fadeIn':
      return setFades(before, clipId, clip.fadeIn + by, clip.fadeOut);
    case 'fadeOut':
      return setFades(before, clipId, clip.fadeIn, clip.fadeOut - by);
  }
}

/** How far a meter bar falls per frame when the sound gets quieter (about 1.5 s from top to bottom). */
const METER_FALL = 0.012;

/**
 * Sets each song's meter bars from the loudest sample just played (0..1). Shown on a decibel scale,
 * -60 dB at the bottom to 0 dB at the top, like REAPER. Writes a CSS variable on the bars directly,
 * so the meters cost no React redraw.
 */
function drawMeters(levels: Map<string, [number, number]>, shown: Map<string, [number, number]>) {
  for (const meter of document.querySelectorAll<HTMLElement>('[data-meter]')) {
    const id = meter.dataset.meter ?? '';
    const peaks = levels.get(id) ?? [0, 0];
    const last = shown.get(id) ?? [0, 0];
    const next = peaks.map((peak, side) => {
      const height = peak > 0.001 ? Math.min(1, 1 + (20 * Math.log10(peak)) / 60) : 0;
      return Math.max(height, last[side] - METER_FALL);
    }) as [number, number];
    shown.set(id, next);
    meter.querySelectorAll<HTMLElement>('.meter-bar').forEach((bar, side) => bar.style.setProperty('--level', next[side].toFixed(3)));
  }
}

/** The project name isn't an undo step: undo and redo keep the name as it is now. */
const keepTitle = (next: History<Project>, now: History<Project>): History<Project> =>
  next === now ? now : { ...next, present: { ...next.present, title: now.present.title } };

export default function EditorApp() {
  const [google, setGoogle] = useState<'loading' | 'ready' | string>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [history, setHistory] = useState(() => startHistory(emptyProject()));
  const [songs, setSongs] = useState<Map<string, LoadedSong>>(new Map());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The picked censored stretch (clicked on the timeline), if any. */
  const [censorId, setCensorId] = useState<string | null>(null);
  const [fading, setFading] = useState<Clip | null>(null);
  /** The song whose BPM window is open (BpmDialog), or null. */
  const [bpmSongId, setBpmSongId] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [zoom, setZoom] = useState(10);
  /** Height of the song rows (a view setting, not saved). */
  const [rowHeight, setRowHeight] = useState(MIN_ROW_HEIGHT);
  /** The timeline's zoom actions, for the toolbar's buttons. */
  const timelineControls = useRef<TimelineControls | null>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** The time selection, dragged in the ruler (not part of the project or of undo). */
  const [selection, setSelection] = useState<TimeRange | null>(null);
  const [loop, setLoop] = useState(false);
  const [gliding, setGliding] = useState<-1 | 0 | 1>(0);
  /** Mute and Solo: listening only (decided 2026-12-02), so not in the project or undo. */
  const [muted, setMuted] = useState<Set<string>>(new Set());
  const [soloed, setSoloed] = useState<Set<string>>(new Set());
  /** Piece 4: where finding each song's BPM is; Snap and the grid size; the click track. View settings only. */
  const [bpmStatus, setBpmStatus] = useState<Map<string, BpmStatus>>(new Map());
  const [snapOn, setSnapOn] = useState(false);
  const [gridSize, setGridSize] = useState<GridSize>('1/4');
  const [clickOn, setClickOn] = useState(false);
  const [clickVolume, setClickVolume] = useState(CLICK_VOLUME);
  const playback = useRef(new Playback());
  /** Where play last started: Stop sends the playhead back here. */
  const playFrom = useRef(0);
  /** True while the time selection is being dragged (the loop is updated once the drag ends). */
  const selecting = useRef(false);
  const main = useRef<HTMLDivElement>(null);
  /** The project when the current drag began (null when not dragging). */
  const dragBefore = useRef<Project | null>(null);

  const project = history.present;
  // The latest project, for steps that finish after an await (state captured earlier may be stale).
  const projectRef = useRef(project);
  projectRef.current = project;
  const selected = selectedId ? (findClip(project, selectedId) ?? null) : null;
  /** The grid's BPM as heard (the project's BPM at the song's Speed), or null before one is found. */
  const gridBpm = heardBpm(project);
  /** With Snap on, a time goes to the nearest grid line. */
  const snap = useCallback(
    (t: number) => (snapOn && gridBpm ? snapToGrid(t, gridStep(gridBpm, gridSize)) : t),
    [snapOn, gridBpm, gridSize],
  );
  // The picked censor and its song (gone after an undo took it away).
  const pickedCensor = (() => {
    for (const song of project.songs) {
      const censor = song.censors.find((c) => c.id === censorId);
      if (censor) return { song, censor };
    }
    return null;
  })();

  useEffect(() => {
    loadGoogle().then(
      () => setGoogle('ready'),
      (err: unknown) => setGoogle(errorText(err)),
    );
  }, []);

  // Short messages disappear by themselves.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // What Play loops: the selection, when Loop is on.
  const loopRange = loop ? selection : null;
  const loopRef = useRef(loopRange);
  loopRef.current = loopRange;

  // Move the playhead along with the sound while playing.
  useEffect(() => {
    const p = playback.current;
    p.onEnded = () => {
      setPlaying(false);
      p.seek(playFrom.current);
      setPosition(playFrom.current);
    };
    if (!playing) return;
    let frame = 0;
    /** What each meter bar shows now (it falls back slowly, so the eye can follow it). */
    const shown = new Map<string, [number, number]>();
    const tick = () => {
      setPosition(p.position());
      drawMeters(p.levels(), shown);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      drawMeters(new Map(), new Map()); // stopped: the meters drop to nothing
    };
  }, [playing]);

  const decoded = useCallback(() => new Map([...songs].map(([id, s]) => [id, s.audio])), [songs]);

  /** After an edit while playing, carry on from the same spot with the edit heard. */
  const replayIfPlaying = useCallback(
    (next: Project) => {
      const p = playback.current;
      if (!p.isPlaying) return;
      // After a speed change, carry on from the same spot in the music, not the same clock time.
      const from = p.playedProject ? followSpeed(p.playedProject, next, p.position()) : p.position();
      void p.play(next, decoded(), from, loopRef.current);
    },
    [decoded],
  );

  // Turning Loop on or off, or a new selection, is heard right away (once a selection drag ends;
  // a selection moved by a Speed slider drag is heard once the slider is let go).
  useEffect(() => {
    if (!selecting.current && !dragBefore.current) replayIfPlaying(projectRef.current);
  }, [loopRange, replayIfPlaying]);

  // A speed change (slider, typed, undo or redo) moves the time selection, the stopped playhead and
  // where Stop returns, so they stay on the same music (the user, 2026-12-02). While playing,
  // replayIfPlaying moves the playhead. The loop is updated here at once, so the replay below hears it.
  const speedsSeen = useRef(project);
  const songsNow = project.songs;
  useEffect(() => {
    const before = speedsSeen.current;
    const after = projectRef.current;
    speedsSeen.current = after;
    if (before.songs === after.songs || after.songs.every((s) => s.speed === speedOf(before, s.id))) return;
    const at = (t: number) => followSpeed(before, after, t);
    const follow = (r: TimeRange): TimeRange => ({ start: at(r.start), end: at(r.end) });
    setSelection((s) => s && follow(s));
    if (loopRef.current) loopRef.current = follow(loopRef.current);
    playFrom.current = at(playFrom.current);
    const p = playback.current;
    if (!p.isPlaying) {
      p.seek(at(p.position()));
      setPosition(p.position());
    }
  }, [songsNow]);

  // Clip edits (not drags in progress, not the name) are heard right away. A speed change moves
  // the clips too, so it's heard this way as well.
  const clips = project.clips;
  useEffect(() => {
    if (!dragBefore.current) replayIfPlaying(projectRef.current);
  }, [clips, replayIfPlaying]);

  // Volume, Mute and Solo are heard right away without a restart (while dragging too).
  const songList = project.songs;
  useEffect(() => {
    const heard = (id: string) => (soloed.size > 0 ? soloed.has(id) : !muted.has(id));
    playback.current.setLevels(projectRef.current, heard);
  }, [songList, muted, soloed]);

  // The click track follows the grid (a BPM fix or a Speed change) and its button and slider.
  useEffect(() => {
    playback.current.setClickTrack({ on: clickOn, volume: clickVolume, beat: gridBpm ? beatLength(gridBpm) : null });
  }, [clickOn, clickVolume, gridBpm]);

  /** One edit that can be undone. */
  const edit = useCallback((change: (p: Project) => Project) => setHistory((h) => record(h, change(h.present))), []);

  /** Runs one step with a busy message; any error is shown in plain words. */
  async function step(work: () => Promise<void>) {
    setError('');
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    }
    setBusy('');
  }

  const startSignIn = () =>
    step(async () => {
      setBusy('Signing in…');
      const s = await signIn();
      if (session) signOut(session);
      setSession(s);
    });

  function endSession() {
    if (session) signOut(session);
    setSession(null);
  }

  /** Puts a downloaded song in the project (step 1: it replaces any song already there). */
  const openSong = useCallback(async (name: string, driveId: string, bytes: Uint8Array) => {
    setBusy(`Reading the audio of ${name}…`);
    const audio = await decodeSong(bytes);
    const channels = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
    const peaks = computePeaks(channels, audio.sampleRate);
    playback.current.pause();
    playback.current.seek(0);
    setPlaying(false);
    setPosition(0);
    playFrom.current = 0;
    setSelectedId(null);
    setSelection(null);
    setMuted(new Set());
    setSoloed(new Set());
    const placed = withOnlySong(projectRef.current, { name, driveId, duration: audio.duration });
    // A new song starts a new undo list (the old song's audio is let go, so its edits can't come back).
    setHistory(startHistory(placed));
    const songId = placed.songs[0].id;
    setSongs(new Map([[songId, { bytes, audio, peaks }]]));
    // Find the BPM in the background (a couple of seconds); the song can be played and edited meanwhile.
    setBpmStatus(new Map([[songId, 'finding']]));
    findBpm(audio).then(
      (bpm) => {
        // Not an edit: put it in every undo step, so undo doesn't take it away (if the song is still open).
        setHistory((h) => (h.present.songs.some((s) => s.id === songId) ? changeAll(h, (p) => setBpm(p, songId, bpm)) : h));
        setBpmStatus((m) => new Map(m).set(songId, 'done'));
      },
      (err: unknown) => {
        console.warn('No BPM found', err);
        setBpmStatus((m) => new Map(m).set(songId, 'failed'));
      },
    );
    // Fit the whole song on the screen.
    const visible = (main.current?.clientWidth ?? 1000) - HEAD_WIDTH - 40;
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, visible / audio.duration)));
    setRowHeight(MIN_ROW_HEIGHT);
  }, []);

  const addSong = (s: Session) =>
    step(async () => {
      const current = project.songs[0];
      if (current && !window.confirm(`This version holds one song. Replace "${current.name}" with a new song?`)) return;
      setBusy('Waiting for a song to be picked…');
      const file = await pickFile(s, 'song');
      if (!file) return;
      setBusy(`Downloading ${file.name} from Drive…`);
      const bytes = await downloadFile(s, file.id);
      await openSong(file.name, file.id, bytes);
    });

  // Lets browser tests open a song without Google (development only, never in the live build).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { gpsdanceTest: object }).gpsdanceTest = {
      openSong: (name: string, bytes: Uint8Array) => step(() => openSong(name, 'test', bytes)),
    };
  });

  /** Play, or Stop: stopping sends the playhead back to where play started (like REAPER). */
  const togglePlay = useCallback(async () => {
    const p = playback.current;
    if (p.isPlaying) {
      p.pause();
      p.seek(playFrom.current);
      setPlaying(false);
      setPosition(playFrom.current);
      return;
    }
    if (project.clips.length === 0) return;
    const from = p.position() >= mixLength(project) ? 0 : p.position();
    playFrom.current = from;
    await p.play(project, decoded(), from, loopRange);
    setPlaying(true);
  }, [project, decoded, loopRange]);

  /** Moves the playhead; while playing, play carries on from there (and Stop comes back there). */
  const seek = useCallback(
    (to: number) => {
      const p = playback.current;
      const spot = Math.max(0, Math.min(to, mixLength(project)));
      playFrom.current = spot;
      if (p.isPlaying) void p.play(project, decoded(), spot, loopRange);
      else p.seek(spot);
      setPosition(spot);
    },
    [project, decoded, loopRange],
  );

  // ---------- Rewind / fast forward (while the button is held) ----------

  const glide = useRef<{ began: number; last: number; resume: boolean; frame: number } | null>(null);

  const startGlide = useCallback(
    (direction: -1 | 1) => {
      if (glide.current || project.clips.length === 0) return;
      const p = playback.current;
      const resume = p.isPlaying;
      if (resume) {
        p.pause();
        setPlaying(false);
      }
      const now = performance.now();
      const g = { began: now, last: now, resume, frame: 0 };
      glide.current = g;
      setGliding(direction);
      const end = mixLength(project);
      const step = (t: number) => {
        const held = (t - g.began) / 1000;
        const by = direction * glideSpeed(held) * Math.max(0, (t - g.last) / 1000);
        const spot = Math.max(0, Math.min(end, p.position() + by));
        g.last = t;
        p.seek(spot);
        setPosition(spot);
        g.frame = requestAnimationFrame(step);
      };
      g.frame = requestAnimationFrame(step);
    },
    [project],
  );

  const endGlide = useCallback(() => {
    const g = glide.current;
    if (!g) return;
    cancelAnimationFrame(g.frame);
    glide.current = null;
    setGliding(0);
    const p = playback.current;
    playFrom.current = p.position();
    if (g.resume) {
      void p.play(projectRef.current, decoded(), p.position(), loopRef.current);
      setPlaying(true);
    }
  }, [decoded]);

  // ---------- Editing tools ----------

  const split = useCallback(() => {
    const target = selected ?? clipAt(project, position);
    if (!target) {
      setToast('Move the playhead into a song first (click the song where you want to cut).');
      return;
    }
    const result = splitClip(project, target.id, position);
    if (!result) {
      setToast('Move the playhead inside the picked song to split it there.');
      return;
    }
    setHistory((h) => record(h, result.project));
    setSelectedId(result.secondId);
  }, [selected, project, position]);

  /** Censor: the time selection plays backward; with a censored stretch picked, it's removed. */
  const censor = useCallback(() => {
    if (pickedCensor) {
      edit((p) => removeCensor(p, pickedCensor.song.id, pickedCensor.censor.id));
      setCensorId(null);
      return;
    }
    if (!selection) {
      setToast('Drag in the ruler over the word first, then click Censor.');
      return;
    }
    // The picked piece if the selection covers it; otherwise every piece under the selection.
    const next =
      (selected && censorSelection(project, selection.start, selection.end, selected.id)) ??
      censorSelection(project, selection.start, selection.end, null);
    if (!next) {
      setToast('The selected time has no song under it.');
      return;
    }
    setHistory((h) => record(h, next));
    setSelection(null);
  }, [pickedCensor, selection, selected, project, edit]);

  const remove = useCallback(() => {
    if (pickedCensor) {
      censor();
      return;
    }
    if (!selected) {
      setToast('Click a song to pick it first.');
      return;
    }
    edit((p) => deleteClip(p, selected.id));
    setSelectedId(null);
  }, [selected, edit, pickedCensor, censor]);

  const openFades = useCallback(() => {
    if (!selected) {
      setToast('Click a song to pick it first.');
      return;
    }
    setFading(selected);
  }, [selected]);

  const hasSong = project.songs.length > 0;

  // The BPM window's song and its decoded audio (the window closes if the song goes away).
  const bpmSong = bpmSongId ? (project.songs.find((s) => s.id === bpmSongId) ?? null) : null;
  const bpmAudio = bpmSongId ? songs.get(bpmSongId)?.audio : undefined;
  const closeBpm = useCallback(() => setBpmSongId(null), []);

  // ---------- Volume and Speed (the song row headers) ----------
  // A whole slider drag is one undo step, like a drag on the timeline; a new speed is heard once
  // the slider is let go (replaying at every step would stutter).
  const songEdits: SongEdits = {
    onBegin: () => {
      dragBefore.current ??= projectRef.current;
    },
    onVolume: (songId, volume) => setHistory((h) => preview(h, setVolume(h.present, songId, volume))),
    onSpeed: (songId, speed) => setHistory((h) => preview(h, setSpeed(h.present, songId, speed))),
    onEnd: () => {
      const before = dragBefore.current;
      dragBefore.current = null;
      if (!before) return;
      setHistory((h) => finishDrag(h, before));
      if (projectRef.current.clips !== before.clips) replayIfPlaying(projectRef.current);
    },
    // Opening the BPM window stops the Editor's own playback (the window has its own player).
    onOpenBpm: (songId) => {
      if (playback.current.isPlaying) void togglePlay();
      setBpmSongId(songId);
    },
  };

  const undoEdit = useCallback(() => setHistory((h) => keepTitle(undo(h), h)), []);
  const redoEdit = useCallback(() => setHistory((h) => keepTitle(redo(h), h)), []);

  // Keys: Space = play/stop, W = back to start, S = split, C = censor, L = loop on/off, Esc = clear the time
  // selection, ← / → held = rewind / fast forward, Delete = delete, Ctrl+Z = undo,
  // Ctrl+Y or Ctrl+Shift+Z = redo.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing = target instanceof Element && target.closest('input, textarea, [role="dialog"]');
      if (typing || fading || bpmSongId) return;
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (event.code === 'Space') {
        // A focused button already answers Space itself (with a click).
        if (target instanceof Element && target.closest('button')) return;
        event.preventDefault();
        void togglePlay();
      } else if (ctrl && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undoEdit();
      } else if (ctrl && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault();
        redoEdit();
      } else if (!ctrl && (event.key === 'Delete' || event.key === 'Backspace') && (selected || pickedCensor)) {
        event.preventDefault();
        remove();
      } else if (!ctrl && !event.altKey && key === 'w' && hasSong) {
        seek(0);
      } else if (!ctrl && !event.altKey && key === 's' && hasSong) {
        split();
      } else if (!ctrl && !event.altKey && key === 'c' && hasSong) {
        censor();
      } else if (!ctrl && !event.altKey && key === 'l' && hasSong) {
        setLoop((on) => !on);
      } else if (!ctrl && !event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && hasSong) {
        // Held keys repeat; startGlide ignores the repeats while a glide is already going.
        event.preventDefault(); // not a sideways scroll of the timeline
        startGlide(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (event.key === 'Escape') {
        setSelection(null);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') endGlide();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    // Switching away while a key is held never sends its key-up.
    window.addEventListener('blur', endGlide);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', endGlide);
    };
  }, [togglePlay, undoEdit, redoEdit, remove, selected, pickedCensor, fading, bpmSongId, seek, split, censor, hasSong, startGlide, endGlide]);

  const peaks = new Map([...songs].map(([id, s]) => [id, s.peaks]));
  const songName = (clip: Clip) => project.songs.find((s) => s.id === clip.songId)?.name ?? '';

  return (
    // Toolbar and transport buttons never keep keyboard focus, so Space always means Play / Stop
    // (a focused button would answer Space with its own click).
    <div className="editor" onMouseDown={(e) => (e.target as Element).closest('.tb, .tk, .ms, .gridsize button') && e.preventDefault()}>
      <header className="header">
        <span className="logo">GPSdance</span>
        <input
          className="proj"
          aria-label="Project name"
          value={project.title}
          onChange={(e) => {
            const title = e.target.value;
            setHistory((h) => preview(h, { ...h.present, title }));
          }}
        />
        <button type="button" className="btn" onClick={undoEdit} disabled={history.past.length === 0} title="Undo (Ctrl+Z)">
          <Icon name="undo" size={16} /> Undo
        </button>
        <button type="button" className="btn" onClick={redoEdit} disabled={history.future.length === 0} title="Redo (Ctrl+Y)">
          <Icon name="redo" size={16} /> Redo
        </button>
        <span className="flex" />
        {session ? (
          <>
            <span className="muted small" title={session.email}>
              {session.name}
            </span>
            <button type="button" className="btn" onClick={endSession}>
              Sign out
            </button>
          </>
        ) : (
          google === 'ready' && (
            <button type="button" className="btn primary" onClick={startSignIn} disabled={!!busy}>
              Sign in with Google
            </button>
          )
        )}
        <a className="small help-link" href="device-check/" title="Will it work on this computer?">
          Device check
        </a>
      </header>

      <div className="toolbar">
        <button type="button" className="tb" onClick={() => session && addSong(session)} disabled={!session || !!busy}>
          <Icon name="add" />
          <span>Add song</span>
        </button>
        <button type="button" className="tb" onClick={split} disabled={!hasSong} title="Cut the song at the playhead (S)">
          <Icon name="split" />
          <span>Split</span>
        </button>
        <button type="button" className={selected ? 'tb' : 'tb dim'} onClick={remove} disabled={!hasSong} title="Delete the picked piece (Delete key)">
          <Icon name="trash" />
          <span>Delete</span>
        </button>
        <span className="tb-sep" />
        <button type="button" className={selected ? 'tb' : 'tb dim'} onClick={openFades} disabled={!hasSong} title="Set fade lengths">
          <Icon name="fade" />
          <span>Fade</span>
        </button>
        <button
          type="button"
          className={selection || pickedCensor ? 'tb' : 'tb dim'}
          onClick={censor}
          disabled={!hasSong}
          title={pickedCensor ? 'Remove this censor (C or Delete)' : 'Play the selected time backward, to hide a word (C)'}
        >
          <Icon name="censor" />
          <span>{pickedCensor ? 'Remove censor' : 'Censor'}</span>
        </button>
        <span className="tb-sep" />
        <button
          type="button"
          className={snapOn ? 'tb on' : 'tb'}
          onClick={() => setSnapOn((on) => !on)}
          disabled={!hasSong}
          title={`Snap to the grid (${snapOn ? 'on' : 'off'}): moving, trimming and clicking land on grid lines${gridBpm ? '' : ' (once the BPM is found)'}`}
          aria-pressed={snapOn}
        >
          <Icon name="magnet" />
          <span>Snap</span>
        </button>
        <div className="gridsize" title="Grid lines: 1/4 is a beat">
          <div className="seg" role="group" aria-label="Grid size">
            {GRID_SIZES.map((size) => (
              <button
                type="button"
                key={size}
                className={size === gridSize ? 'on' : ''}
                aria-pressed={size === gridSize}
                disabled={!hasSong}
                onClick={() => setGridSize(size)}
              >
                {size}
              </button>
            ))}
          </div>
          <span className="muted">Grid</span>
        </div>
        <span className="tb-sep" />
        <button type="button" className="tb" onClick={() => timelineControls.current?.zoomBy(1 / ZOOM_STEP)} disabled={!hasSong} title="Zoom out (or the mouse wheel)">
          <Icon name="zoomOut" />
          <span>Zoom out</span>
        </button>
        <button type="button" className="tb" onClick={() => timelineControls.current?.zoomBy(ZOOM_STEP)} disabled={!hasSong} title="Zoom in (or the mouse wheel)">
          <Icon name="zoomIn" />
          <span>Zoom in</span>
        </button>
        <button
          type="button"
          className="tb"
          onClick={() => timelineControls.current?.fitSelection()}
          disabled={!hasSong || !selection}
          title={selection ? 'Zoom to the selected time' : 'Zoom to the selected time (drag in the ruler to select time first)'}
        >
          <Icon name="fit" />
          <span>Fit selection</span>
        </button>
        <span className="tb-hint">
          {!hasSong
            ? ''
            : pickedCensor
              ? 'This stretch plays backward. Drag its white edges to adjust it; Delete removes it.'
              : selection
                ? 'Click Censor (C) to play the selected time backward, or Loop (L) to repeat it.'
                : selected
              ? `${songName(selected)} is picked. Drag its sides to trim; drag a top corner (or a fade's white line) to fade.`
              : 'Click a song to pick it. Drag in the ruler to select time.'}
        </span>
      </div>

      <main className="main" ref={main}>
        {hasSong ? (
          <Timeline
            project={project}
            peaks={peaks}
            pixelsPerSecond={zoom}
            rowHeight={rowHeight}
            onView={(pps, height) => {
              setZoom(pps);
              setRowHeight(height);
            }}
            controls={timelineControls}
            position={position}
            follow={playing || gliding !== 0}
            selection={selection}
            selectedId={selected?.id ?? null}
            censorId={pickedCensor?.censor.id ?? null}
            onSeek={seek}
            onPickCensor={setCensorId}
            onSelectTime={(range, done) => {
              selecting.current = !done;
              setSelection(range);
              setCensorId(null);
            }}
            onSelect={(id) => {
              setSelectedId(id);
              if (!id) setCensorId(null);
            }}
            onDragStart={() => {
              dragBefore.current = projectRef.current;
            }}
            onDrag={(kind, clipId, by, dragCensorId) => {
              const before = dragBefore.current;
              if (before) setHistory((h) => preview(h, applyDrag(before, kind, clipId, by, dragCensorId, snap)));
            }}
            bpmStatus={bpmStatus}
            gridBpm={gridBpm}
            gridSize={gridSize}
            snap={snap}
            songEdits={songEdits}
            muted={muted}
            soloed={soloed}
            onToggleListen={(songId, which) => {
              const flip = (set: Set<string>) => {
                const next = new Set(set);
                if (!next.delete(songId)) next.add(songId);
                return next;
              };
              if (which === 'mute') setMuted(flip);
              else setSoloed(flip);
            }}
            onDragEnd={() => {
              const before = dragBefore.current;
              dragBefore.current = null;
              if (!before) return;
              setHistory((h) => finishDrag(h, before));
              if (projectRef.current !== before) replayIfPlaying(projectRef.current);
            }}
          />
        ) : (
          <div className="welcome">
            {google === 'loading' && <p>Getting Google sign-in ready…</p>}
            {google !== 'loading' && google !== 'ready' && (
              <p className="error">
                Couldn't reach Google sign-in: {google}. The app needs accounts.google.com and apis.google.com.
              </p>
            )}
            {google === 'ready' && !session && (
              <>
                <h1>Build your routine music</h1>
                <p className="muted">Sign in with your district Google account to open songs from your Drive.</p>
                <button type="button" className="btn primary big" onClick={startSignIn} disabled={!!busy}>
                  Sign in with Google
                </button>
              </>
            )}
            {session && (
              <>
                <h1>Pick a song to start</h1>
                <p className="muted">Songs open from your Google Drive. The song in Drive is never changed.</p>
                <button type="button" className="btn primary big" onClick={() => addSong(session)} disabled={!!busy}>
                  <Icon name="add" size={18} /> Add a song from Drive
                </button>
              </>
            )}
          </div>
        )}
        {busy && <div className="busy">{busy}</div>}
        {error && (
          <div className="error-bar" role="alert">
            {error}
            <button type="button" className="btn small" onClick={() => setError('')}>
              OK
            </button>
          </div>
        )}
      </main>

      <Transport
        enabled={hasSong}
        playing={playing}
        gliding={gliding}
        loop={loop}
        hasSelection={!!selection}
        position={position}
        length={mixLength(project)}
        onToStart={() => seek(0)}
        onPlay={() => void togglePlay()}
        onGlide={startGlide}
        onGlideEnd={endGlide}
        onLoop={() => setLoop((on) => !on)}
        place={gridBpm ? formatPlace(gridPlace(position, gridBpm)) : null}
        clickOn={clickOn}
        clickVolume={clickVolume}
        onClick={() => setClickOn((on) => !on)}
        onClickVolume={setClickVolume}
      />

      {fading && (
        <FadeDialog
          clip={fading}
          speed={speedOf(project, fading.songId)}
          songName={songName(fading)}
          onCancel={() => setFading(null)}
          onApply={(fadeIn, fadeOut) => {
            edit((p) => setFades(p, fading.id, fadeIn, fadeOut));
            setFading(null);
          }}
        />
      )}
      {bpmSong && bpmAudio && (
        <BpmDialog
          songName={bpmSong.name}
          bpm={bpmSong.bpm}
          audio={bpmAudio}
          onCancel={closeBpm}
          onUse={(bpm) => {
            if (bpm !== bpmSong.bpm) edit((p) => setBpm(p, bpmSong.id, bpm));
            setBpmSongId(null);
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
