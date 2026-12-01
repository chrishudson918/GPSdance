// The timeline (option A, docs/design/editor.md): a time ruler on top, one row per song with its
// name beside it, the song's clips drawn as waveforms, and the playhead.
//
// Mouse: click the ruler or an empty part of a row to move the playhead. Click a clip to pick it
// (and move the playhead there); drag it to move it, drag its edges to trim, drag the white dots at
// its top corners to fade. The Editor turns drags into edits (EditorApp.tsx, `dragTo`).

import { memo, useEffect, useRef, type PointerEvent } from 'react';
import { peakBetween, type Peaks } from '../audio/peaks';
import { clipLength, mixLength, type Clip, type Project, type Song } from '../project/project';
import { formatTime, rulerStep } from './format';

export const HEAD_WIDTH = 220;
const ROW_HEIGHT = 72;
const CLIP_TOP = 18; // the colored name bar on each clip
/** Canvases are drawn in tiles no wider than this (browsers limit a canvas's size). */
const TILE_WIDTH = 2048;
/** A press that moves less than this many pixels is a click, not a drag. */
const DRAG_START = 3;

/** Bright song colors on the dark background (option A). */
export const SONG_COLORS = ['#4f8cff', '#ff9f43', '#2ed47a', '#c86bfa', '#ff5e7e', '#22c7d6'];

/** What part of a clip is being dragged. */
export type DragKind = 'move' | 'trimStart' | 'trimEnd' | 'fadeIn' | 'fadeOut';

interface Props {
  project: Project;
  peaks: Map<string, Peaks>;
  /** Zoom: pixels per second of the mix. */
  pixelsPerSecond: number;
  position: number;
  playing: boolean;
  selectedId: string | null;
  onSeek: (seconds: number) => void;
  onZoom: (factor: number) => void;
  onSelect: (clipId: string | null) => void;
  onDragStart: () => void;
  /** `by` = seconds the mouse has moved since the drag began (not since the last call). */
  onDrag: (kind: DragKind, clipId: string, by: number) => void;
  onDragEnd: () => void;
}

export default function Timeline(props: Props) {
  const { project, peaks, pixelsPerSecond: pps, position, playing, selectedId, onSeek, onZoom, onSelect } = props;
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

  function seekFromClick(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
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
          <div className="ruler" style={{ width }} onPointerDown={seekFromClick}>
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
            <div
              className="lane"
              style={{ width }}
              onPointerDown={(event) => {
                onSelect(null);
                seekFromClick(event);
              }}
            >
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
                    selected={clip.id === selectedId}
                    timeline={props}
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
  selected: boolean;
  /** The timeline's callbacks (for picking, dragging and moving the playhead). */
  timeline: Props;
}

function ClipView({ clip, song, peaks, pps, color, selected, timeline }: ClipProps) {
  const drag = useRef<{ kind: DragKind; x0: number; moved: boolean } | null>(null);
  const width = Math.max(4, clipLength(clip) * pps);
  const height = ROW_HEIGHT - 8 - 2 - CLIP_TOP;
  const fadeIn = clip.fadeIn * pps;
  const fadeOut = clip.fadeOut * pps;

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.stopPropagation(); // not a click on the empty row
    const handle = (event.target as HTMLElement).closest<HTMLElement>('[data-drag]')?.dataset.drag as DragKind | undefined;
    drag.current = { kind: handle ?? 'move', x0: event.clientX, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    timeline.onSelect(clip.id);
    timeline.onDragStart();
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < DRAG_START) return;
    d.moved = true;
    timeline.onDrag(d.kind, clip.id, dx / pps);
  }

  function up(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    timeline.onDragEnd();
    // A plain click on the clip also moves the playhead there (handy before Split).
    if (!d.moved && d.kind === 'move') {
      const rect = event.currentTarget.getBoundingClientRect();
      timeline.onSeek(clip.start + (event.clientX - rect.left) / pps);
    }
  }

  return (
    <div
      className={selected ? 'clip sel' : 'clip'}
      style={{ left: clip.start * pps, width, ['--c' as string]: color }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div className="clip-top">
        <span>{song.name}</span>
      </div>
      <Waveform peaks={peaks} width={width} height={height} srcIn={clip.srcIn} pps={pps} color={color} />
      <svg className="clip-fades" width={width} height={height}>
        {fadeIn > 0 && (
          <>
            <polygon points={`0,0 ${fadeIn},0 0,${height}`} fill="rgba(0,0,0,.55)" />
            <line x1="0" y1={height} x2={fadeIn} y2="0" stroke="#fff" strokeWidth="1.5" />
          </>
        )}
        {fadeOut > 0 && (
          <>
            <polygon points={`${width - fadeOut},0 ${width},0 ${width},${height}`} fill="rgba(0,0,0,.55)" />
            <line x1={width - fadeOut} y1="0" x2={width} y2={height} stroke="#fff" strokeWidth="1.5" />
          </>
        )}
      </svg>
      <div className="h-trim l" data-drag="trimStart" title="Drag to trim the start" />
      <div className="h-trim r" data-drag="trimEnd" title="Drag to trim the end" />
      <div className="h-fade l" data-drag="fadeIn" style={{ left: fadeIn }} title="Drag to fade in" />
      <div className="h-fade r" data-drag="fadeOut" style={{ right: fadeOut }} title="Drag to fade out" />
    </div>
  );
}

interface WaveProps {
  peaks: Peaks | undefined;
  width: number;
  height: number;
  srcIn: number;
  pps: number;
  color: string;
}

/** A clip's waveform, in tiles (only redrawn when the clip's part of the song or the zoom changes). */
const Waveform = memo(function Waveform({ peaks, width, height, srcIn, pps, color }: WaveProps) {
  const tiles = [];
  for (let x = 0; x < width; x += TILE_WIDTH) {
    tiles.push(
      <WaveTile key={x} peaks={peaks} from={x} width={Math.min(TILE_WIDTH, width - x)} height={height} srcIn={srcIn} pps={pps} color={color} />,
    );
  }
  return <div className="clip-wave">{tiles}</div>;
});

interface TileProps {
  peaks: Peaks | undefined;
  /** Where this tile starts, in pixels from the clip's left edge. */
  from: number;
  width: number;
  height: number;
  srcIn: number;
  pps: number;
  color: string;
}

/** One piece of a clip's waveform: a bar per pixel column, mirrored around the middle. */
function WaveTile({ peaks, from, width, height, srcIn, pps, color }: TileProps) {
  const canvas = useRef<HTMLCanvasElement>(null);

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
  }, [peaks, from, width, height, srcIn, pps, color]);

  return <canvas ref={canvas} style={{ left: from, width, height }} />;
}
