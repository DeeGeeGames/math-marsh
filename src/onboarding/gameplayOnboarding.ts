import type { MathDifficulty } from '../ecs/types';
import { equationPromptKindForLevel } from '../math/equations';

export type GameplayOnboardingCompletion = 'pending' | 'completed' | 'skipped';
export type GameplayOnboardingKind = 'basics' | 'operands' | 'operandAndResult';

export const SCRIPTED_TUTORIAL_STEPS = [
  {
    id: 'move',
    title: 'Fly to a pad',
    copy: 'Arrows, D-pad or click',
    picture: 'move',
  },
  {
    id: 'identifyTarget',
    title: 'Find 8',
    copy: '',
    picture: [3, 5, { pad: 8 }],
  },
  {
    id: 'eat',
    title: 'Eat 8',
    copy: 'Eat button, Space or click again',
    picture: 'eat',
  },
  {
    id: 'feedback',
    title: 'Watch the clock!',
    copy: 'More time or less time?',
    picture: 'feedback',
  },
  {
    id: 'enemyDanger',
    title: 'Dodge the lizard!',
    copy: 'Hits cost time.',
    picture: 'danger',
  },
] as const;

export const OPERAND_TUTORIAL_STEPS = [
  {
    id: 'emptySpots',
    title: 'Find two numbers',
    copy: 'Left to right',
    picture: [null, null, 8],
  },
  {
    id: 'firstNumber',
    title: 'Find 3',
    copy: '',
    picture: [{ pad: 3 }, null, 8],
  },
  {
    id: 'eatFirstNumber',
    title: 'Eat 3',
    copy: '',
    picture: [{ pad: 3 }, null, 8],
  },
  {
    id: 'secondNumber',
    title: 'Now find 5',
    copy: '',
    picture: [3, { pad: 5 }, 8],
  },
  {
    id: 'finishEquation',
    title: 'Eat 5',
    copy: '',
    picture: [3, { pad: 5 }, 8],
  },
] as const;

export const OPERAND_AND_RESULT_TUTORIAL_STEPS = [
  {
    id: 'emptySpots',
    title: 'Fill both gaps',
    copy: 'Left to right',
    picture: [3, null, null],
  },
  {
    id: 'firstNumber',
    title: 'Find 5',
    copy: '',
    picture: [3, { pad: 5 }, null],
  },
  {
    id: 'eatFirstNumber',
    title: 'Eat 5',
    copy: '',
    picture: [3, { pad: 5 }, null],
  },
  {
    id: 'secondNumber',
    title: 'Now find 8',
    copy: '',
    picture: [3, 5, { pad: 8 }],
  },
  {
    id: 'finishEquation',
    title: 'Eat 8',
    copy: '5 first, then 8',
    picture: [3, 5, { pad: 8 }],
  },
] as const;

export type GameplayOnboardingReturn =
  | { kind: 'newGame' }
  | { kind: 'level'; level: number }
  | { kind: 'nextTutorial' }
  | { kind: 'previousScreen' };

export type GameplayOnboardingPlayerSnapshot = {
  position: { x: number; y: number; rotation?: number };
  remainingTimeSeconds: number;
  gameOverPending?: boolean | undefined;
  pathFollower: {
    anchorGridX: number;
    anchorGridY: number;
    breadcrumbs: Array<{ x: number; y: number }>;
    speed: number;
  };
};

export type GameplayOnboardingSession =
  | { active: false }
  | {
      active: true;
      kind: GameplayOnboardingKind;
      isReplay: boolean;
      stepIndex: number;
      returnTo: GameplayOnboardingReturn;
      playerSnapshot?: GameplayOnboardingPlayerSnapshot | undefined;
    };

export const ONBOARDING_STORAGE_KEYS = {
  basics: 'math-marsh.gameplayOnboarding',
  operands: 'math-marsh.operandOnboarding',
  operandAndResult: 'math-marsh.operandAndResultOnboarding',
} as const satisfies Record<GameplayOnboardingKind, string>;

export function onboardingCompletionFromStoredValue(
  value: string | null,
): GameplayOnboardingCompletion {
  return value === 'completed' || value === 'skipped' ? value : 'pending';
}

export function loadOnboardingCompletion(
  kind: GameplayOnboardingKind,
): GameplayOnboardingCompletion {
  try {
    if (typeof localStorage === 'undefined') return 'pending';
    return onboardingCompletionFromStoredValue(localStorage.getItem(ONBOARDING_STORAGE_KEYS[kind]));
  } catch {
    return 'pending';
  }
}

export function saveOnboardingCompletion(
  kind: GameplayOnboardingKind,
  completion: Exclude<GameplayOnboardingCompletion, 'pending'>,
): void {
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEYS[kind], completion);
  } catch {
    // Storage can be unavailable in private browsing or locked-down shells.
    // The ECS resource still preserves the choice for the current session.
  }
}

export function skippedOnboardingCompletion(
  completion: GameplayOnboardingCompletion,
): GameplayOnboardingCompletion {
  return completion === 'pending' ? 'skipped' : completion;
}

export function completedOnboardingCompletion(
  completion: GameplayOnboardingCompletion,
): GameplayOnboardingCompletion {
  return completion === 'pending' ? 'completed' : completion;
}

export function shouldStartOperandTutorial(
  nextLevel: number,
  difficulty: MathDifficulty,
  completion: GameplayOnboardingCompletion,
): boolean {
  return nextLevel === 2 && completion === 'pending'
    && equationPromptKindForLevel(nextLevel, difficulty) === 'selectOperands';
}

export function shouldStartOperandAndResultTutorial(
  nextLevel: number,
  difficulty: MathDifficulty,
  completion: GameplayOnboardingCompletion,
): boolean {
  return nextLevel === 3 && completion === 'pending'
    && equationPromptKindForLevel(nextLevel, difficulty) === 'selectOperandAndResult';
}

const TUTORIAL_STEPS = {
  basics: SCRIPTED_TUTORIAL_STEPS,
  operands: OPERAND_TUTORIAL_STEPS,
  operandAndResult: OPERAND_AND_RESULT_TUTORIAL_STEPS,
} as const;

const TUTORIAL_HUD_LABELS = {
  basics: 'Tutorial',
  operands: 'Learn Level 2',
  operandAndResult: 'Learn Level 3',
} as const;

type Slot = number | { readonly pad: number } | null;
export type TutorialPicture = 'flyToEight' | 'move' | 'eat' | 'feedback' | 'danger' | readonly [Slot, Slot, Slot];
type TutorialStep = Readonly<{ id: string; title: string; copy: string; picture: TutorialPicture }>;

export function tutorialSteps(
  kind: GameplayOnboardingKind,
): readonly TutorialStep[] {
  return TUTORIAL_STEPS[kind];
}

export function tutorialHudLabel(session: GameplayOnboardingSession): string | undefined {
  if (!session.active) return undefined;
  return TUTORIAL_HUD_LABELS[session.kind];
}

export function tutorialStepIndex(kind: GameplayOnboardingKind, index: number): number {
  return Math.max(0, Math.min(tutorialSteps(kind).length - 1, index));
}

export function createGameplayOnboardingSession(
  kind: GameplayOnboardingKind,
  isReplay: boolean,
  returnTo: GameplayOnboardingReturn,
  playerSnapshot?: GameplayOnboardingPlayerSnapshot,
): GameplayOnboardingSession {
  return { active: true, kind, isReplay, stepIndex: 0, returnTo, playerSnapshot };
}
