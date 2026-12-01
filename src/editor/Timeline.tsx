// The timeline (option A, docs/design/editor.md): a time ruler on top, one row per song with its
// name beside it, the song's clips drawn as waveforms, and the playhead. Clicking the ruler or a
// row moves the playhead.

import { memo, useEffect, useRef, type MouseEvent } from 'react';
import { peakBetween, type Peaks } from '../audio/peaks';
import { clipLength, mixLength, type Clip, type Project, type Song } from '../project/project';
import { formatTime, rulerStep } from './format';

export const HEAD_WIDTH = 220;
const ROW_HEIGHT = 72;
const CLIP_TOP = 18; // the colored name bar on each clip
/** Canvases are drawn in tiles no wider than this (browsers limit a canvas's size). */
const TILE_WIDTH = 2048;

/** Bright song colors on the dark background (option A). */
export const SONG_COLORS = ['#4f8cff', '#ff9f43', '#2ed47a', '#c86bfa', '#ff5e7e', '#22c7d6'];

interface Props {
  project: Project;
  peaks: Map<string, Peaks>;
  /** Zoom: pixels per second of the mix. */
  pixelsPerSecond: number;
  position: number;
  playing: boolean;
  onSeek: (seconds: number) => void;
  onZoom: (factor: number) => void;
}

export default function Timeline({ project, peaks, pixelsPerSecond: pps, position, playing, onSeek, onZoom }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const end = mixLength(project);
  // A minute of empty space after the mix, and at least the width of the screen.
  const viewWidth = (scroller.current?.clientWidth ?? 1000) - HEAD_WIDTH;
  const total = Math.max(end + 60, viewWidth / pps);
  const width = Math.ceil(total * pps);

  // While playing, keep the playhead in view: when it reaches the right edge, page forward.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const x = position * pps;
    const visible = el.clientWidth - HEAD_WIDTH;
    if (x > el.scrollLeft + visible - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 40);
  }, [position, playing, pps]);

  function seekFromClick(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, (event.clientX - rect.left) / pps));
  }

  return (
    <div className="tl-scroll" ref={scroller}>
      <div className="tl-inner" style={{ width: HEAD_WIDTH + width }}>
        <div className="ruler-row">
          <div className="corner" style={{ width: HEAD_WIDTH }}>
            <button type="button" className="btn" onClick={() => onZoom(1 / 1.5)} title="Zoom out">
              −
            </button>
            <button type="button" className="btn" onClick={() => onZoom(1.5)} title="Zoom in">
              +
            </button>
            <span className="muted small">Zoom</span>
          </div>
          <div className="ruler" style={{ width }} onMouseDown={seekFromClick}>
            <Ruler total={total} pps={pps} />
            <div className="ph-head" style={{ left: position * pps }} />
          </div>
        </div>

        {project.songs.map((song, i) => (
          <div className="row" key={song.id} style={{ height: ROW_HEIGHT }}>
            <div className="rowhead" style={{ width: HEAD_WIDTH, ['--c' as string]: SONG_COLORS[i % SONG_COLORS.length] }}>
              <div className="rh-name" title={song.name}>
                <span className="dot" />
                {song.name}
              </div>
              <div className="rh-sub">{formatTime(song.duration)} long</div>
            </div>
            <div className="lane" style={{ width }} onMouseDown={seekFromClick}>
              {project.clips
                .filter((clip) => clip.songId === song.id)
                .map((clip) => (
                  <ClipView
                    key={clip.id}
                    clip={clip}
                    song={song}
                    peaks={peaks.get(song.id)}
                    pps={pps}
                    color={SONG_COLORS[i % SONG_COLORS.length]}
                  />
                ))}
            </div>
          </div>
        ))}

        <div
          className="ph-line"
          style={{ left: HEAD_WIDTH + position * pps, height: project.songs.length * (ROW_HEIGHT + 1) }}
        />
      </div>
    </div>
  );
}

const Ruler = memo(function Ruler({ total, pps }: { total: number; pps: number }) {
  const { major, minor } = rulerStep(pps);
  const ticks = [];
  for (let i = 0; i * minor <= total; i++) {
    const t = i * minor;
    const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    ticks.push(
      <div key={i} className={isMajor ? 'tick' : 'tick minor'} style={{ left: t * pps }}>
        {isMajor ? formatTime(t) : ''}
      </div>,
    );
  }
  return <>{ticks}</>;
});

interface ClipProps {
  clip: Clip;
  song: Song;
  peaks: Peaks | undefined;
  pps: number;
  color: string;
}

const ClipView = memo(function ClipView({ clip, song, peaks, pps, color }: ClipProps) {
  const width = Math.max(4, clipLength(clip) * pps);
  const tiles = [];
  for (let x = 0; x < width; x += TILE_WIDTH) {
    tiles.push(
      <WaveTile key={x} peaks={peaks} from={x} width={Math.min(TILE_WIDTH, width - x)} srcIn={clip.srcIn} pps={pps} color={color} />,
    );
  }
  return (
    <div className="clip" style={{ left: clip.start * pps, width, ['--c' as string]: color }}>
      <div className="clip-top">
        <span>{song.name}</span>
      </div>
      <div className="clip-wave">{tiles}</div>
    </div>
  );
});

interface TileProps {
  peaks: Peaks | undefined;
  /** Where this tile starts, in pixels from the clip's left edge. */
  from: number;
  width: number;
  srcIn: number;
  pps: number;
  color: string;
}

/** One piece of a clip's waveform: a bar per pixel column, mirrored around the middle. */
function WaveTile({ peaks, from, width, srcIn, pps, color }: TileProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const height = ROW_HEIGHT - 8 - 2 - CLIP_TOP;

  useEffect(() => {
    const el = canvas.current;
    if (!el || !peaks) return;
    const scale = window.devicePixelRatio || 1;
    el.width = Math.ceil(width * scale);
    el.height = Math.ceil(height * scale);
    const g = el.getContext('2d');
    if (!g) return;
    g.scale(scale, scale);
    g.fillStyle = color;
    g.globalAlpha = 0.85;
    const middle = height / 2;
    for (let x = 0; x < width; x++) {
      const t = srcIn + (from + x) / pps;
      const level = peakBetween(peaks, t, t + 1 / pps);
      const h = Math.max(0.5, level * (middle - 1));
      g.fillRect(x, middle - h, 1, h * 2);
    }
  }, [peaks, from, width, srcIn, pps, color, height]);

  return <canvas ref={canvas} style={{ left: from, width, height }} />;
}
