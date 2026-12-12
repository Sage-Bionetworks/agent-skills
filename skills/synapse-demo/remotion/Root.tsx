import React from 'react';
import { CalculateMetadataFunction, Composition, staticFile } from 'remotion';
import { Demo, DemoProps } from './Demo';
import { computeLayout, Narration, Storyboard, Timeline } from './segments';

// `npm run use-take -- <episode>` copies the take's storyboard.json + timeline.json into public/take/.
const calculateMetadata: CalculateMetadataFunction<DemoProps> = async ({ props }) => {
  const load = async <T,>(f: string) => (await fetch(staticFile(`take/${f}`))).json() as Promise<T>;
  const [storyboard, timeline] = await Promise.all([load<Storyboard>('storyboard.json'), load<Timeline>('timeline.json')]);
  // Optional: written by `npm run narrate`. Absent -> silent video.
  const narrationRes = await fetch(staticFile('take/narration/manifest.json'));
  const narration = narrationRes.ok ? ((await narrationRes.json()) as Narration) : null;
  const layout = computeLayout(timeline, storyboard, narration);
  const body = layout.segments.reduce((n, s) => n + s.frames, 0);
  const { fps, width, height } = storyboard;
  return {
    fps,
    width,
    height,
    durationInFrames: layout.introFrames + body + layout.outroFrames,
    props: { ...props, storyboard, timeline, layout },
  };
};

const placeholder: Storyboard = {
  title: '', subtitle: '', outro: { headline: '', lines: [], url: '' },
  fps: 30, width: 1920, height: 1080, steps: [],
};

export const Root: React.FC = () => (
  <Composition
    id="Demo"
    component={Demo}
    fps={30}
    width={1920}
    height={1080}
    durationInFrames={1}
    defaultProps={{ storyboard: placeholder, timeline: null, layout: null }}
    calculateMetadata={calculateMetadata}
  />
);
