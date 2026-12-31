import { html, svg, type TemplateResult } from 'lit-html';
import { flyMoveSide, flyEatSide, lizardWalkToward } from '../ecs/assets';
import { GAME_CONFIG } from '../config';
import { drawNumberedPad, drawTimeAdjustmentLabel } from '../ecs/systems/render/mathProblems';
import type { TutorialPicture } from './gameplayOnboarding';

// Each sheet contains eight square frames. Clip one pose to its own viewport.
const pose = function(sheet: string, x: number, frame = 0): TemplateResult {
  return svg`<svg x=${x} y="0" width="88" height="88" viewBox="0 0 1 1" overflow="hidden">
    <image href=${sheet} x=${-frame} width="8" height="1"/>
  </svg>`;
};

// Cache stills from the same canvas drawing routines used on the pond.
const stills = new Map<number | 'damage', string>();
const pondStill = function(item: number | 'damage'): string {
  const cached = stills.get(item);
  if (cached) return cached;
  const size = GAME_CONFIG.GRID.CELL_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Tutorial illustration requires a 2D canvas');
  ctx.scale(2, 2);
  if (item === 'damage') {
    ctx.translate(size / 2, size / 2);
    drawTimeAdjustmentLabel(ctx, -GAME_CONFIG.GAMEPLAY.DAMAGE_PENALTY_SECONDS);
  } else {
    drawNumberedPad(ctx, item);
  }
  const image = canvas.toDataURL();
  stills.set(item, image);
  return image;
};

const pad = function(value: number): TemplateResult {
  return svg`<image href=${pondStill(value)} x="-42" y="-42" width="84" height="84"/>
    <g class="tutorial-tap" transform="translate(7 14) rotate(-25)">
      <circle r="9" fill="none" stroke="#ffbd33" stroke-width="4"/>
      <path d="M-4 15V0a4 4 0 0 1 8 0v9l12 3q5 1 5 6l-3 14H0L-12 16q-1-6 5-4Z"
        fill="white" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
    </g>`;
};

const clock = function(x: number, gain: boolean): TemplateResult {
  return svg`<g transform="translate(${x} 44)" stroke-width="4" stroke-linecap="round">
    <circle r="22" fill="white" stroke="currentColor"/>
    <path d="M0 -13V0L10 6" fill="none" stroke="currentColor"/>
    <circle cx="18" cy="16" r="14" fill=${gain ? '#357328' : '#b93123'}/>
    <path d=${gain ? 'M11 16h14M18 9v14' : 'M11 16h14'} stroke="white"/>
  </g>`;
};

const scene = function(picture: TutorialPicture): TemplateResult {
  switch (picture) {
    case 'move':
      return svg`${pose(flyMoveSide, 6)}
        <path d="M98 44h54m-14-14 14 14-14 14" stroke="currentColor" fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <g transform="translate(207 44)">${pad(15)}</g>`;
    case 'eat':
      return svg`${pose(flyEatSide, 15, 3)}
        <g transform="translate(122 44)">${pad(8)}</g>
        <path d="m175 44 15 16 34-37" stroke="#357328" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'feedback':
      return svg`<path d="m9 44 12 13 26-29" stroke="#357328" stroke-width="8" fill="none"/>
        ${clock(84, true)}
        <path d="M144 29l30 30m0-30-30 30" stroke="#b93123" stroke-width="8"/>
        ${clock(213, false)}`;
    case 'danger':
      return svg`${pose(lizardWalkToward, 42)}
        <image href=${pondStill('damage')} x="100" y="-40" width="168" height="168"/>`;
    default:
      return svg`<text x="80" y="55">+</text><text x="180" y="55">=</text>
        ${picture.map((slot, i) => svg`<g transform="translate(${30 + 100 * i} 44)">
          ${slot === null
            ? svg`<rect x="-24" y="-27" width="48" height="54" rx="10" fill="white" stroke="currentColor" stroke-dasharray="6 4" stroke-width="3"/><text y="11">?</text>`
            : typeof slot === 'number' ? svg`<text y="11">${slot}</text>` : pad(slot.pad)}
        </g>`)}`;
  }
};

export const tutorialPicture = function(picture: TutorialPicture): TemplateResult {
  return html`<svg class="tutorial-picture" viewBox="-6 0 282 102" aria-hidden="true">
    ${scene(picture)}
  </svg>`;
};
