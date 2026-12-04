import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Freeze,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { Box, Layout, NarrationLine, Segment, Storyboard, Timeline } from './segments';

export type DemoProps = { storyboard: Storyboard; timeline: Timeline | null; layout: Layout | null };

const Voice: React.FC<{ line: NarrationLine | null | undefined }> = ({ line }) =>
  line?.file ? <Audio src={staticFile(`take/narration/${line.file}`)} /> : null;

const NAVY = '#1f3a56';
const ACCENT = '#2f7cf6';
const FONT = '"DM Sans", "Inter", "Helvetica Neue", Arial, sans-serif';

const fadeInOut = (frame: number, total: number, edge = 8) =>
  interpolate(frame, [0, edge, total - edge, total], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

const TitleCard: React.FC<{ title: string; subtitle: string }> = ({ title, subtitle }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const rise = spring({ frame, fps, config: { damping: 200 } });
  return (
    <AbsoluteFill style={{ background: NAVY, justifyContent: 'center', alignItems: 'center', opacity: fadeInOut(frame, durationInFrames) }}>
      <div style={{ transform: `translateY(${(1 - rise) * 30}px)`, textAlign: 'center', fontFamily: FONT, color: 'white' }}>
        <div style={{ fontSize: 30, letterSpacing: 6, textTransform: 'uppercase', color: '#9fc3ff', marginBottom: 24 }}>Synapse Curator</div>
        <div style={{ fontSize: 84, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
        <div style={{ fontSize: 38, marginTop: 24, color: '#d5e2f2' }}>{subtitle}</div>
      </div>
    </AbsoluteFill>
  );
};

const Caption: React.FC<{ text: string; animate: boolean }> = ({ text, animate }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = animate ? spring({ frame, fps, config: { damping: 200 }, durationInFrames: 14 }) : 1;
  return (
    <div style={{
      position: 'absolute', left: '50%', bottom: 64,
      transform: `translate(-50%, ${(1 - p) * 24}px)`, opacity: p,
      background: 'rgba(17, 30, 46, 0.88)', color: 'white', fontFamily: FONT, fontSize: 40, fontWeight: 500,
      padding: '18px 34px', borderRadius: 14, boxShadow: '0 10px 30px rgba(0,0,0,0.25)', whiteSpace: 'nowrap',
    }}>
      {text}
    </div>
  );
};

const SpeedBadge: React.FC<{ speed: number }> = ({ speed }) => (
  <div style={{
    position: 'absolute', top: 40, right: 48, background: ACCENT, color: 'white', fontFamily: FONT,
    fontSize: 34, fontWeight: 700, padding: '8px 20px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 10,
  }}>
    <span style={{ fontSize: 28 }}>▶▶</span>{speed}×
  </div>
);

// Ease into a region (with padding), hold, ease back out at the end of the segment.
function zoomTransform(box: Box, frame: number, total: number, W: number, H: number) {
  if (!box) return 'none';
  const pad = 140;
  // Capture is ~0.7 Mbps VP9: beyond ~1.6x, compression artifacts show.
  const scale = Math.min(1.6, Math.max(1, Math.min(W / (box.width + pad * 2), H / (box.height + pad * 2))));
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const ramp = Math.min(18, Math.floor(total / 3));
  const k = interpolate(frame, [0, ramp, total - ramp, total], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic),
  });
  const s = 1 + (scale - 1) * k;
  // Keep the zoomed region on screen: translate so (cx, cy) moves toward the center, clamped to edges.
  const tx = Math.max(Math.min((W / 2 - cx) * k * s, (s - 1) * W / 2), -(s - 1) * W / 2);
  const ty = Math.max(Math.min((H / 2 - cy) * k * s, (s - 1) * H / 2), -(s - 1) * H / 2);
  return `translate(${tx}px, ${ty}px) scale(${s})`;
}

const Clip: React.FC<{ seg: Segment }> = ({ seg }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const trimBefore = Math.round((seg.srcStartMs / 1000) * fps);
  const trimAfter = Math.round((seg.srcEndMs / 1000) * fps);
  return (
    <AbsoluteFill style={{ background: 'white' }}>
      <AbsoluteFill style={{ transform: zoomTransform(seg.zoomBox, frame, seg.frames, width, height), transformOrigin: 'center center' }}>
        {/* If the narration outlasts the clip, hold its last frame until the line finishes. */}
        <Freeze frame={seg.videoFrames - 1} active={f => f >= seg.videoFrames}>
          <OffthreadVideo src={staticFile(`take/${seg.video}`)} trimBefore={trimBefore} trimAfter={trimAfter} playbackRate={seg.speed} muted />
        </Freeze>
      </AbsoluteFill>
      {seg.speed > 1 && frame < seg.videoFrames && <SpeedBadge speed={seg.speed} />}
      <Caption text={seg.caption} animate={!seg.continuesCaption} />
      <Voice line={seg.narration} />
    </AbsoluteFill>
  );
};

const Outro: React.FC<{ sb: Storyboard; still: string | null; aiVoice: boolean }> = ({ sb, still, aiVoice }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 200 } });
  return (
    <AbsoluteFill style={{ background: NAVY, opacity: interpolate(frame, [durationInFrames - 10, durationInFrames], [1, 0], { extrapolateLeft: 'clamp' }) }}>
      {still && <Img src={staticFile(`take/${still}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.18, filter: 'blur(6px)' }} />}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', fontFamily: FONT, color: 'white', textAlign: 'center' }}>
        <div style={{ transform: `scale(${0.96 + 0.04 * p})`, opacity: p }}>
          {/* Long headlines: keep side margins and split into even lines (no lone last word). */}
          <div style={{ fontSize: 70, fontWeight: 700, marginBottom: 36, maxWidth: 1500, marginInline: 'auto', textWrap: 'balance', lineHeight: 1.15 }}>{sb.outro.headline}</div>
          {sb.outro.lines.map(l => (
            <div key={l} style={{ fontSize: 38, color: '#d5e2f2', marginBottom: 12 }}>{l}</div>
          ))}
          <div style={{ fontSize: 34, color: '#9fc3ff', marginTop: 40, letterSpacing: 2 }}>{sb.outro.url}</div>
          {/* TTS providers require disclosing AI-generated voices to viewers,
              e.g. https://openai.com/policies/usage-policies/ */}
          {aiVoice && <div style={{ fontSize: 22, color: '#9fb4cc', marginTop: 28 }}>Narration: AI-generated voice</div>}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const Demo: React.FC<DemoProps> = ({ storyboard: sb, timeline, layout }) => {
  if (!layout) return null;
  const { introFrames: intro, outroFrames, segments, narration } = layout;
  let from = intro;
  const still = timeline?.shots?.synced?.file ?? timeline?.shots?.['grid-filled']?.file ?? null;
  return (
    <AbsoluteFill style={{ background: NAVY }}>
      <Sequence durationInFrames={intro}>
        <TitleCard title={sb.title} subtitle={sb.subtitle} />
        <Voice line={narration?.lines.intro} />
      </Sequence>
      {segments.map((seg, i) => {
        const start = from;
        from += seg.frames;
        return (
          <Sequence key={i} from={start} durationInFrames={seg.frames}>
            <Clip seg={seg} />
          </Sequence>
        );
      })}
      <Sequence from={from} durationInFrames={outroFrames}>
        <Outro sb={sb} still={still} aiVoice={!!narration?.aiVoice} />
        <Voice line={narration?.lines.outro} />
      </Sequence>
    </AbsoluteFill>
  );
};
