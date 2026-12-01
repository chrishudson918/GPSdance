// The Editor (docs/design/editor.md, option A), being built in pieces (docs/design/build-plan.md).
// Piece 1: sign in with Google, pick a song from Drive, see its waveform, play it, move the playhead.

import { useCallback, useEffect, useRef, useState } from 'react';
import { computePeaks, type Peaks } from '../audio/peaks';
import { decodeSong, Playback } from '../audio/playback';
import { downloadFile, DriveError, loadGoogle, pickFile, signIn, signOut, type Session } from '../google/google';
import { emptyProject, mixLength, withOnlySong, type Project } from '../project/project';
import { formatTime } from './format';
import { Icon } from './icons';
import Timeline, { HEAD_WIDTH } from './Timeline';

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

export default function EditorApp() {
  const [google, setGoogle] = useState<'loading' | 'ready' | string>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [project, setProject] = useState<Project>(emptyProject);
  const [songs, setSongs] = useState<Map<string, LoadedSong>>(new Map());
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(10);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playback = useRef(new Playback());
  const main = useRef<HTMLDivElement>(null);
  // The latest project, for steps that finish after an await (state captured earlier may be stale).
  const projectRef = useRef(project);
  projectRef.current = project;

  useEffect(() => {
    loadGoogle().then(
      () => setGoogle('ready'),
      (err: unknown) => setGoogle(errorText(err)),
    );
  }, []);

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
    const placed = withOnlySong(projectRef.current, { name, driveId, duration: audio.duration });
    setProject(placed);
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
    const audio = new Map([...songs].map(([id, s]) => [id, s.audio]));
    await p.play(project, audio, p.position());
    setPlaying(true);
  }, [project, songs]);

  const seek = useCallback(
    (to: number) => {
      const p = playback.current;
      const spot = Math.min(to, mixLength(project));
      if (p.isPlaying) {
        const audio = new Map([...songs].map(([id, s]) => [id, s.audio]));
        void p.play(project, audio, spot);
      } else {
        p.seek(spot);
      }
      setPosition(spot);
    },
    [project, songs],
  );

  // Space = play/pause (not while typing in a box).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A focused button already answers Space itself (with a click), and a text box needs the space.
      const target = event.target;
      if (event.code !== 'Space' || (target instanceof Element && target.closest('input, textarea, button'))) return;
      event.preventDefault();
      void togglePlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay]);

  const hasSong = project.songs.length > 0;
  const peaks = new Map([...songs].map(([id, s]) => [id, s.peaks]));

  return (
    <div className="editor">
      <header className="header">
        <span className="logo">GPSdance</span>
        <input
          className="proj"
          aria-label="Project name"
          value={project.title}
          onChange={(e) => setProject((p) => ({ ...p, title: e.target.value }))}
        />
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
        <span className="tb-hint">
          {hasSong ? 'Click the timeline to move the playhead. Space = play/pause.' : ''}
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
            onSeek={seek}
            onZoom={(factor) => setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor)))}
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
    </div>
  );
}
