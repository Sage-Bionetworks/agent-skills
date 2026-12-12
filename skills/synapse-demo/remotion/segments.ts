// Turn a capture timeline + storyboard (+ optional narration) into an edit decision list.
export type Box = { x: number; y: number; width: number; height: number } | null;

export type Timeline = {
  take: string;
  pages: Record<string, { video: string | null }>;
  steps: { id: string; page: string; t: number; end?: number; round?: number }[];
  shots?: Record<string, { file: string; box: Box }>;
};

export type StoryStep = {
  id: string;
  caption: string;
  narration?: string; // spoken line (default: caption; "" = silent)
  zoom?: string;
  speedup?: number;
  maxSeconds?: number;
};

export type Storyboard = {
  title: string;
  subtitle: string;
  outro: { headline: string; lines: string[]; url: string };
  narration?: { intro?: string; outro?: string };
  fps: number;
  width: number;
  height: number;
  steps: StoryStep[];
};

// Written by capture/narrate.mjs to public/take/narration/manifest.json.
export type NarrationLine = { text: string; seconds: number; file: string | null };
export type Narration = { provider: string; aiVoice: boolean; lines: Record<string, NarrationLine> };

export type Segment = {
  id: string;
  caption: string;
  video: string; // file name under public/take/
  srcStartMs: number;
  srcEndMs: number;
  speed: number;
  videoFrames: number; // frames of actual video; beyond this the last frame is held
  frames: number; // output frames (>= videoFrames when narration needs more time)
  zoomBox: Box;
  continuesCaption: boolean; // same caption as previous segment: don't re-animate
  narration: NarrationLine | null;
};

export type Layout = { introFrames: number; outroFrames: number; segments: Segment[]; narration: Narration | null };

// Which still's bounding box each named zoom uses.
const ZOOM_SHOTS: Record<string, string> = {
  validation: 'grid-empty',
  filled: 'grid-filled',
  'chat-input': 'attached',
};

const LEAD_MS = 300; // start a beat before each step's action
const TAIL_MS = 2200; // last step on a page: hold this long after its mark
const NARRATION_PAD_S = 0.6; // breathing room after a spoken line

const framesFor = (seconds: number, fps: number) => Math.ceil((seconds + NARRATION_PAD_S) * fps);

export function computeLayout(tl: Timeline, sb: Storyboard, narration: Narration | null): Layout {
  const { fps } = sb;
  const byId = new Map(sb.steps.map(s => [s.id, s]));
  const spoken = new Set<string>(); // each step's line plays once (e.g. on the first confirm round)
  const segments: Segment[] = [];
  tl.steps.forEach((step, i) => {
    const story = byId.get(step.id);
    if (!story) return; // e.g. the trailing "end" marker
    const video = tl.pages[step.page]?.video;
    if (!video) return;
    const next = tl.steps.slice(i + 1).find(s => s.page === step.page);
    const srcStartMs = Math.max(0, step.t - LEAD_MS);
    const naturalEndMs = next ? next.t - LEAD_MS : step.t + TAIL_MS;
    // maxSeconds caps the SOURCE duration (trims dead time such as waiting on a save).
    const srcEndMs = story.maxSeconds ? Math.min(naturalEndMs, srcStartMs + story.maxSeconds * 1000) : naturalEndMs;
    if (srcEndMs <= srcStartMs) return;
    const speed = story.speedup ?? 1;
    const videoFrames = Math.max(1, Math.round(((srcEndMs - srcStartMs) / 1000) * fps / speed));
    const line = narration && !spoken.has(step.id) ? narration.lines[step.id] ?? null : null;
    if (line) spoken.add(step.id);
    const shotName = story.zoom ? ZOOM_SHOTS[story.zoom] : undefined;
    const prev = segments[segments.length - 1];
    segments.push({
      id: step.id,
      caption: story.caption,
      video,
      srcStartMs,
      srcEndMs,
      speed,
      videoFrames,
      frames: line ? Math.max(videoFrames, framesFor(line.seconds, fps)) : videoFrames,
      zoomBox: shotName ? tl.shots?.[shotName]?.box ?? null : null,
      continuesCaption: prev?.caption === story.caption,
      narration: line,
    });
  });
  const intro = narration?.lines.intro;
  const outro = narration?.lines.outro;
  return {
    introFrames: Math.max(Math.round(3.2 * fps), intro ? framesFor(intro.seconds, fps) + 10 : 0),
    outroFrames: Math.max(Math.round(4.5 * fps), outro ? framesFor(outro.seconds, fps) + 20 : 0),
    segments,
    narration,
  };
}
