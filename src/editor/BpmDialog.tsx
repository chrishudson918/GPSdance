// The BPM window (mockup /mockups/bpm-tap/, option A, picked 2026-12-02): opened by clicking a song's
// BPM chip. A mini player plays the whole song file at 100% (trims, Speed and censors don't apply),
// so a tap gives the song's own BPM; the grid still follows Speed as before. A big Tap button (or T)
// shows a live whole-number BPM; typing one still works. Nothing changes until "Use this BPM"
// (one undo step). Space plays or pauses the mini player, Esc closes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { audioContext } from '../audio/playback';
import { addTap, formatBpm, TAPS_NEEDED, tapBpm, typedBpm } from '../project/grid';
import { formatTime } from './format';
import { Icon } from './icons';

interface Props {
  songName: string;
  /** The song's BPM now (null if none was found). */
  bpm: number | null;
  /** The decoded song file. */
  audio: AudioBuffer;
  onUse: (bpm: number) => void;
  onCancel: () => void;
}

export default function BpmDialog({ songName, bpm, audio, onUse, onCancel }: Props) {
  const [taps, setTaps] = useState<number[]>([]);
  const [typed, setTyped] = useState('');
  const [hit, setHit] = useState(false);
  const player = useMiniPlayer(audio);

  const tapped = tapBpm(taps);
  const chosen = typed.trim() !== '' ? typedBpm(typed) : tapped;

  const tap = useCallback(() => {
    setTaps((t) => addTap(t, performance.now()));
    setTyped('');
    setHit(true);
    window.setTimeout(() => setHit(false), 90);
  }, []);

  const use = useCallback(() => {
    if (chosen !== null) onUse(chosen);
  }, [chosen, onUse]);

  // T taps, Space plays / pauses, Esc closes, Enter uses the BPM; anywhere on the page while the
  // window is open (the page often has no focus to send keys to the window itself).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const inText = event.target instanceof HTMLInputElement && event.target.type === 'text';
      if (event.key === 'Escape') onCancel();
      else if (event.key === 'Enter' && (inText || !(event.target instanceof HTMLButtonElement))) {
        event.preventDefault();
        use();
      } else if (inText || event.repeat) return;
      else if (event.key.toLowerCase() === 't') tap();
      else if (event.code === 'Space') {
        event.preventDefault();
        player.toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, use, tap, player]);

  const left = TAPS_NEEDED - taps.length;
  return (
    <div className="dlg-back" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dlg bpm-dlg" role="dialog" aria-label="Song BPM">
        <h2>BPM: {songName}</h2>
        <div className="dlg-body">
          <div className="mini-player">
            <button type="button" className="mini-play" onClick={player.toggle} aria-label={player.playing ? 'Pause' : 'Play'} title="Play or pause the song at 100% (Space)">
              <Icon name={player.playing ? 'pause' : 'play'} size={18} />
            </button>
            <input
              type="range"
              aria-label="Song position"
              min={0}
              max={audio.duration}
              step={0.1}
              value={player.position}
              onChange={(e) => player.seek(Number(e.target.value))}
              onPointerUp={(e) => e.currentTarget.blur()}
            />
            <span className="mini-time">
              {formatTime(player.position)} / {formatTime(audio.duration)}
            </span>
          </div>
          <div className="tap-line">
            <button
              type="button"
              className={hit ? 'tap-pad hit' : 'tap-pad'}
              // On press, not on release, so a tap lands where the beat is felt.
              onPointerDown={(e) => {
                e.preventDefault();
                tap();
              }}
              onKeyDown={(e) => e.code === 'Space' && e.preventDefault()}
            >
              <b>TAP</b>
              <small>tap with the beat (or press T)</small>
            </button>
            <div className="tap-readout">
              <div className="tap-big">{tapped ?? '—'}</div>
              <div className="muted small">
                {tapped !== null
                  ? `from ${taps.length} taps · keep tapping to steady it`
                  : left > 0 && taps.length > 0
                    ? `Tap ${left} more`
                    : taps.length >= TAPS_NEEDED
                      ? 'Too fast or slow: tap again'
                      : `Tap ${TAPS_NEEDED} times`}
              </div>
            </div>
          </div>
          <label className="bpm-typed">
            Or type it:
            <input type="text" inputMode="decimal" aria-label="Type a BPM" value={typed} onChange={(e) => setTyped(e.target.value)} />
            BPM
            <span className="bpm-now">
              Now: <b>{bpm === null ? '—' : formatBpm(bpm)}</b>
            </span>
          </label>
        </div>
        <div className="dlg-foot">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={chosen === null}
            onClick={use}
            title={typed.trim() !== '' && chosen === null ? 'Type a BPM from 40 to 250' : undefined}
          >
            Use this BPM
          </button>
        </div>
      </div>
    </div>
  );
}

/** Plays one decoded song from a position at 100%, for the BPM window. Stops when the window closes. */
function useMiniPlayer(audio: AudioBuffer) {
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const source = useRef<AudioBufferSourceNode | null>(null);
  /** Audio-clock time when play started, and the song position it started from. */
  const started = useRef({ at: 0, from: 0 });
  const timer = useRef<number | undefined>(undefined);

  const now = () => Math.min(audio.duration, started.current.from + (audioContext().currentTime - started.current.at));

  const stop = useCallback(() => {
    window.clearInterval(timer.current);
    const s = source.current;
    source.current = null;
    if (s) {
      s.onended = null;
      s.stop();
      s.disconnect();
    }
  }, []);

  const start = useCallback(
    async (from: number) => {
      stop();
      const ctx = audioContext();
      if (ctx.state !== 'running') await ctx.resume();
      const s = ctx.createBufferSource();
      s.buffer = audio;
      s.connect(ctx.destination);
      const at = from >= audio.duration - 0.05 ? 0 : from;
      started.current = { at: ctx.currentTime, from: at };
      s.start(ctx.currentTime, at);
      s.onended = () => {
        stop();
        setPlaying(false);
        setPosition(0);
      };
      source.current = s;
      setPlaying(true);
      setPosition(at);
      // A timer, not animation frames: it keeps going in a hidden or background tab.
      timer.current = window.setInterval(() => setPosition(now()), 50);
    },
    [audio, stop],
  );

  const toggle = useCallback(() => {
    if (source.current) {
      const at = now();
      stop();
      setPlaying(false);
      setPosition(at);
    } else void start(position);
  }, [position, start, stop]);

  const seek = useCallback(
    (to: number) => {
      setPosition(to);
      if (source.current) void start(to);
    },
    [start],
  );

  useEffect(() => stop, [stop]);

  return { playing, position, toggle, seek };
}
