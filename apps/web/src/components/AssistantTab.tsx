/**
 * What is seen of the assistant put aside: a tab that grows softly out of the edge of the screen, with the microphone or
 * the number of waiting utterances. Only the look, about 16 by 63 px: the button around it (`AssistantButton`) brings the
 * hit area and the name. `tone`: a figure's tab is a card like its small sign, the round button's is red like the button.
 */
import { useId } from 'react';
import { IconMic } from '@/components/icons';

/** Its width at rest. */
export const TAB_WIDTH = 16;

/** The right edge is x = 0, the middle y = 0; `pull` px wider while a finger draws it into the page. */
function outline(pull: number) {
  const x = -15.5 - pull;
  const round = Math.min(8, 7 + pull * 0.2) / 2;
  return `M1 -34C1 -24 ${x} -29 ${x} ${-22 + round}V${22 - round}C${x} 29 1 24 1 34`;
}

export function AssistantTab({
  edge,
  tone,
  waiting = 0,
  pull = 0,
}: {
  edge: 'left' | 'right';
  tone: 'card' | 'red';
  waiting?: number;
  pull?: number;
}) {
  const fill = useId();
  const d = outline(pull);
  const width = TAB_WIDTH + pull;
  return (
    <span className="ai-tab" data-edge={edge} data-tone={tone} style={{ width }}>
      <svg viewBox={`${-width} -34 ${width} 68`} width={width} height={68} aria-hidden>
        <radialGradient id={fill} cx="0.2" cy="0.25" r="1">
          <stop offset="0" stopColor="var(--ai-face-hi)" />
          <stop offset="1" stopColor="var(--ai-face)" />
        </radialGradient>
        <path className="ai-tab-shade" d={d} />
        <path className="ai-tab-shape" d={d} fill={tone === 'red' ? `url(#${fill})` : 'var(--card)'} />
      </svg>
      {waiting > 0 ? (
        <span className="ai-tab-count">{waiting}</span>
      ) : (
        // Smaller and bolder than the icon steps: it has to read inside the 16 px of the tab (drawn to the figure).
        <IconMic className="size-3" strokeWidth={2.6} aria-hidden />
      )}
    </span>
  );
}
