import type { BoardSize } from './boardGeometry';
import type { Timer, TimerComponentTypes } from 'ecspresso/plugins/scripting/timers';
import type { TweenComponentTypes } from 'ecspresso/plugins/scripting/tween';
import type { CoroutineComponentTypes } from 'ecspresso/plugins/scripting/coroutine';
import type { AIBehavior, EnemyType } from '../types/shared';
import type { BoardPoint } from './lilyPads';
import type {
  GameplayOnboardingKind,
  GameplayOnboardingReturn,
  GameplayOnboardingSession,
} from '../onboarding/gameplayOnboarding';
import type { MathRoundSummary, MathSession } from './mathMode';
import type { PlayerProfilesState } from '../profiles/types';
import type { ProfilePersistence } from '../profiles/persistence';

export type GameAction = 'up' | 'down' | 'left' | 'right' | 'eat' | 'back' | 'skip' | 'pause';

export type TimerSlot =
  | 'gameplayClock'
  | 'webExpiry'
  | 'webBuild'
  | 'enemySpawnTelegraph'
  | 'frogTongueWindup'
  | 'damageFeedback'
  | 'freeze'
  | 'invulnerability'
  | 'deathDelay'
  | 'enemyMove'
  | 'enemyRespawn'
  | 'enemySpawn'
  | 'problemSpawn';

export type GameTimer = Timer<TimerSlot>;

export interface Components {
  position: {
    x: number;
    y: number;
    // 0 = up, 90 = right, 180 = down, 270 = left
    rotation?: number;
  };
  shake: {
    intensity: number;
    duration: number;  // seconds
    elapsed: number;   // seconds
    offsetX: number;
    offsetY: number;
  };
  renderable: {
    shape: 'circle' | 'rectangle' | 'image';
    color: string;
    size: number;
    layer: number;
    imageSrc?: string | undefined;
    imageWidth?: number;
    imageHeight?: number;
    spriteSheet?: {
      frameCount: number;
      frameIndex: number;
      flipX?: boolean | undefined;
    } | undefined;
  };
  spriteAnimation: {
    elapsed: number;
    duration: number;
    currentStep: number;
    steps: Array<{
      imageSrc: string;
      frameCount: number;
      duration: number;
      flipX?: boolean;
      reverse?: boolean;
      staticFrameIndex?: number;
    }>;
  };
  frogSprite: {
    facing: 'toward' | 'away' | 'left' | 'right';
  };
  enemySprite: {
    facing: 'toward' | 'away' | 'left' | 'right';
  };
  playerSprite: {
    facing: 'toward' | 'away' | 'left' | 'right';
    elapsed: number;
  };
  player: {
    gameOverPending?: boolean | undefined;
    deathScale: number;
  };
  enemy: {
    enemyType: EnemyType;
    behaviorType: AIBehavior;
    plannedMove?: { x: number; y: number };
    aiState?: {
      targetGridX: number;
      targetGridY: number;
      path: Array<{ x: number, y: number }>;
      pathIndex: number;
      lastPathUpdate: number;
    };
    waypoints?: Array<{ x: number, y: number }>;
    currentWaypoint?: number;
    guardPosition?: { x: number, y: number };
    guardMoveDue?: boolean;
  };
  enemyElimination: {
    deathScale: number;
    impact?: {
      x: number;
      y: number;
      rotation: number;
      landed: number;
      played: boolean;
      age: number;
    };
  };
  eliminationCelebration: {
    enemyIds: readonly number[];
    /** Null until a member lands; seconds thereafter, paused with gameplay. */
    age: number | null;
  };
  mathProblem: {
    value: number;
    difficulty: number;
    consumed: boolean;
  };
  answerConsumption: {
    startedAt: number;
  };
  selectionDisruption: {
    startedAt: number;
  };
  timeAdjustment: {
    startedAt: number;
    seconds: number;
    source: { x: number; y: number };
  };
  collider: {
    width: number;
    height: number;
    group: string;
  };
  health: {
    current: number;
    max: number;
  };
  spiderWeb: {
    freezeTime: number;
  };
  frogTongue: {
    direction: { x: number; y: number };
    maxRange: number;
    currentLength: number;
    segments: Array<{ x: number; y: number }>;
    phase: 'idle' | 'windingUp' | 'extending' | 'holding' | 'retracting';
  };
  pathFollower: {
    // Grid cell the fly was last snapped to; the implicit "behind" waypoint
    // that the fly returns to when the queue is truncated to empty mid-segment.
    anchorGridX: number;
    anchorGridY: number;
    breadcrumbs: Array<{ x: number; y: number }>;
    speed: number;
  };
}

export type AllComponents = Components
  & TimerComponentTypes<TimerSlot>
  & TweenComponentTypes
  & CoroutineComponentTypes;

// Must be a `type` (not `interface`) so it satisfies ecspresso's
// `Record<string, unknown>` screen-config constraint.
export type PlayingScreenConfig = { level: number; isFreshGame: boolean };
export type TutorialScreenConfig = {
  kind: GameplayOnboardingKind;
  isReplay: boolean;
  returnTo: GameplayOnboardingReturn;
};
export type LevelCompleteScreenConfig = {
  completedLevel: number;
  nextLevel: number;
  startedAt: number;
};
export type LevelCompleteScreenState = LevelCompleteScreenConfig & {
  transitionStarted: boolean;
};

export type SettingsReturnScreen =
	| 'menu'
	| 'modeSelect'
	| 'howToPlay'
	| 'playing'
	| 'tutorial'
	| 'paused'
	| 'gameOver';
export type SettingsScreenConfig = { returnTo: SettingsReturnScreen };
export type PlayerProfileActionScreenConfig = { profileId: string };

export type MathDifficulty = 'easy' | 'medium' | 'expert';
export type EquationOperation = 'add' | 'subtract' | 'multiply' | 'divide';
export type GameMode = readonly [EquationOperation, ...EquationOperation[]];
export type EquationPromptKind = 'selectOperands' | 'selectResult' | 'selectOperandAndResult'
  | 'selectLeftOperand' | 'selectRightOperand';

export interface EquationValueRange {
  min: number;
  max: number;
}

export interface EquationOperandRanges {
  left: EquationValueRange;
  right: EquationValueRange;
}

export type EquationFeedbackKind = 'correct' | 'incorrect';

export interface EquationFeedback {
  kind: EquationFeedbackKind;
  startedAt: number;
  displayText?: string;
  durationMs?: number;
  nextMode?: BaseEquationModeState;
}

export interface BaseEquationModeState {
  operation: EquationOperation;
  promptKind: EquationPromptKind;
  difficulty: MathDifficulty;
  operandsRequired: number;
  target: number | null;
  promptValues: number[];
  selectedProblemIds: number[];
  clearedThisLevel: number;
  level: number;
  operandRanges: EquationOperandRanges;
  /** Practice bounds for the values selected by this prompt. */
  decoyRange?: EquationValueRange;
}

export interface EquationModeState extends BaseEquationModeState {
  partialSelection?: { problemId: number; startedAt: number } | undefined;
  feedback?: EquationFeedback | undefined;
  changeNotice?: {
    startedAt: number;
    origin: Readonly<{ x: number; y: number }>;
    reason: 'answerBlocked' | 'answerUnavailable';
  };
}

export interface Resources {
  steamAppRole: import('../platform/desktop').SteamAppRole;
  demoArcadeRun: import('./demoArcade').DemoArcadeRun | null;
  practiceSession: import('./practiceSession').PracticeSession | null;
  playerProfiles: PlayerProfilesState;
  profilePersistence: ProfilePersistence;
  mathSession: MathSession | null;
  mathRoundSummary: MathRoundSummary | null;
  equationsSolvedThisBoard: number;
  mathRoundCompletedThisBoard: boolean;
  controllerSelection: import('./controllerSelection').ControllerSelection;
  gameMode: GameMode;
  mathDifficulty: MathDifficulty;
  board: BoardSize;
  currentLevel: number;
  startingLevel: number;
  levelSelectionUnlocked: boolean;
  remainingTimeSeconds: number;
  equationsSolved: number;
  enemySpawn: { index: number; roster: readonly EnemyType[] };
  equationMode: EquationModeState;
  inputPrompt: import('../ui/inputPrompts').InputPromptState;
  gameplayOnboardingSession: GameplayOnboardingSession;
  tapRequest: BoardPoint | null;
  tapEat: { x: number; y: number } | null;
  tapFeedback: { x: number; y: number; startedAt: number } | null;
}
