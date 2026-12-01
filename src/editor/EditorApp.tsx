// The Editor (docs/design/editor.md, option A), being built in pieces (docs/design/build-plan.md).
// Piece 1: sign in with Google, pick a song from Drive, see its waveform, play it, move the playhead.
// Piece 2: pick a clip; trim, move, split, delete; fades; unlimited undo/redo.

import { useCallback, useEffect, useRef, useState } from 'react';
import { computePeaks, type Peaks } from '../audio/peaks';
import { decodeSong, Playback } from '../audio/playback';
import { downloadFile, DriveError, loadGoogle, pickFile, signIn, signOut, type Session } from '../google/google';
import {
  clipAt,
  deleteClip,
  emptyProject,
  findClip,
  mixLength,
  moveClip,
  setFades,
  splitClip,
  trimEnd,
  trimStart,
  withOnlySong,
  type Clip,
  type Project,
} from '../project/project';
import FadeDialog from './FadeDialog';
import { formatTime } from './format';
import { finishDrag, preview, record, redo, startHistory, undo, type History } from './history';
import { Icon } from './icons';
import Timeline, { HEAD_WIDTH, type DragKind } from './Timeline';

/** What's held for each song while it's open: its file (for saving later), audio and waveform. */
interface LoadedSong {
  bytes: Uint8Array;
  audio: AudioBuffer;
  peaks: Peaks;
}

const MIN_ZOOM = 1; // pixels per second
const MAX_ZOOM = 200;

function errorText(err: unknown): string {
  if (err instanceof DriveError && err.status === 401) return 'Your Google sign-in has run out (it lasts an hour). Sign in again.';
  if (err instanceof DriveError && err.status === 404) return "That file isn't in Drive anymore, or this account can't open it.";
  if (err instanceof Error && err.name === 'EncodingError') return "That file couldn't be read as audio. Try an MP3, M4A or WAV.";
  return err instanceof Error ? err.message : String(err);
}

/** A drag turned into an edit, measured from the project as it was when the drag began. */
function applyDrag(before: Project, kind: DragKind, clipId: string, by: number): Project {
  const clip = findClip(before, clipId);
  if (!clip) return before;
  switch (kind) {
    case 'move':
      return moveClip(before, clipId, by);
    case 'trimStart':
      return trimStart(before, clipId, by);
    case 'trimEnd':
      return trimEnd(before, clipId, by);
    case 'fadeIn':
      return setFades(before, clipId, clip.fadeIn + by, clip.fadeOut);
    case 'fadeOut':
      return setFades(before, clipId, clip.fadeIn, clip.fadeOut - by);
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
  const [fading, setFading] = useState<Clip | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [zoom, setZoom] = useState(10);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playback = useRef(new Playback());
  const main = useRef<HTMLDivElement>(null);
  /** The project when the current drag began (null when not dragging). */
  const dragBefore = useRef<Project | null>(null);

  const project = history.present;
  // The latest project, for steps that finish after an await (state captured earlier may be stale).
  const projectRef = useRef(project);
  projectRef.current = project;
  const selected = selectedId ? (findClip(project, selectedId) ?? null) : null;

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

  // Move the playhead along with the sound while playing.
  useEffect(() => {
    const p = playback.current;
    p.onEnded = () => {
      setPlaying(false);
      setPosition(p.position());
    };
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      setPosition(p.position());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const decoded = useCallback(() => new Map([...songs].map(([id, s]) => [id, s.audio])), [songs]);

  /** After an edit while playing, carry on from the same spot with the edit heard. */
  const replayIfPlaying = useCallback(
    (next: Project) => {
      const p = playback.current;
      if (p.isPlaying) void p.play(next, decoded(), p.position());
    },
    [decoded],
  );

  // Clip edits (not drags in progress, not the name) are heard right away.
  const clips = project.clips;
  useEffect(() => {
    if (!dragBefore.current) replayIfPlaying(projectRef.current);
  }, [clips, replayIfPlaying]);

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
    setSelectedId(null);
    const placed = withOnlySong(projectRef.current, { name, driveId, duration: audio.duration });
    // A new song starts a new undo list (the old song's audio is let go, so its edits can't come back).
    setHistory(startHistory(placed));
    setSongs(new Map([[placed.songs[0].id, { bytes, audio, peaks }]]));
    // Fit the whole song on the screen.
    const visible = (main.current?.clientWidth ?? 1000) - HEAD_WIDTH - 40;
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, visible / audio.duration)));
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

  const togglePlay = useCallback(async () => {
    const p = playback.current;
    if (p.isPlaying) {
      p.pause();
      setPlaying(false);
      setPosition(p.position());
      return;
    }
    if (project.clips.length === 0) return;
    await p.play(project, decoded(), p.position());
    setPlaying(true);
  }, [project, decoded]);

  const seek = useCallback(
    (to: number) => {
      const p = playback.current;
      const spot = Math.min(to, mixLength(project));
      if (p.isPlaying) void p.play(project, decoded(), spot);
      else p.seek(spot);
      setPosition(spot);
    },
    [project, decoded],
  );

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

  const remove = useCallback(() => {
    if (!selected) {
      setToast('Click a song to pick it first.');
      return;
    }
    edit((p) => deleteClip(p, selected.id));
    setSelectedId(null);
  }, [selected, edit]);

  const openFades = useCallback(() => {
    if (!selected) {
      setToast('Click a song to pick it first.');
      return;
    }
    setFading(selected);
  }, [selected]);

  const undoEdit = useCallback(() => setHistory((h) => keepTitle(undo(h), h)), []);
  const redoEdit = useCallback(() => setHistory((h) => keepTitle(redo(h), h)), []);

  // Keys: Space = play/pause, Delete = delete, Ctrl+Z = undo, Ctrl+Y or Ctrl+Shift+Z = redo.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing = target instanceof Element && target.closest('input, textarea, [role="dialog"]');
      if (typing || fading) return;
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
      } else if (!ctrl && (event.key === 'Delete' || event.key === 'Backspace') && selected) {
        event.preventDefault();
        remove();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, undoEdit, redoEdit, remove, selected, fading]);

  const hasSong = project.songs.length > 0;
  const peaks = new Map([...songs].map(([id, s]) => [id, s.peaks]));
  const songName = (clip: Clip) => project.songs.find((s) => s.id === clip.songId)?.name ?? '';

  return (
    <div className="editor">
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
        <span className="time">
          {formatTime(position, true)} <small>/ {formatTime(mixLength(project))}</small>
        </span>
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
        <button type="button" className="tb play" onClick={() => void togglePlay()} disabled={!hasSong}>
          <Icon name={playing ? 'pause' : 'play'} />
          <span>{playing ? 'Pause' : 'Play'}</span>
        </button>
        <span className="tb-sep" />
        <button type="button" className="tb" onClick={() => session && addSong(session)} disabled={!session || !!busy}>
          <Icon name="add" />
          <span>Add song</span>
        </button>
        <button type="button" className="tb" onClick={split} disabled={!hasSong} title="Cut the song at the playhead">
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
        <span className="tb-hint">
          {!hasSong
            ? ''
            : selected
              ? `${songName(selected)} is picked. Drag its edges to trim, the white dots to fade.`
              : 'Click a song to pick it. Space = play/pause.'}
        </span>
      </div>

      <main className="main" ref={main}>
        {hasSong ? (
          <Timeline
            project={project}
            peaks={peaks}
            pixelsPerSecond={zoom}
            position={position}
            playing={playing}
            selectedId={selected?.id ?? null}
            onSeek={seek}
            onZoom={(factor) => setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor)))}
            onSelect={setSelectedId}
            onDragStart={() => {
              dragBefore.current = projectRef.current;
            }}
            onDrag={(kind, clipId, by) => {
              const before = dragBefore.current;
              if (before) setHistory((h) => preview(h, applyDrag(before, kind, clipId, by)));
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

      {fading && (
        <FadeDialog
          clip={fading}
          songName={songName(fading)}
          onCancel={() => setFading(null)}
          onApply={(fadeIn, fadeOut) => {
            edit((p) => setFades(p, fading.id, fadeIn, fadeOut));
            setFading(null);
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
