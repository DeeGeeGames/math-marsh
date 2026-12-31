import { tutorialSteps, type GameplayOnboardingSession } from './gameplayOnboarding';

export const shouldShowTutorialTouchGuidance = function(
	touchSupported: boolean,
	controllerConnected: boolean,
): boolean {
	return touchSupported && !controllerConnected;
};

type TutorialTouchGuidance = Readonly<{
	action: 'move' | 'eat';
	copy: string;
}>;

export const tutorialTouchGuidance = function(session: GameplayOnboardingSession): TutorialTouchGuidance | undefined {
	if (!session.active) return undefined;
	const step = tutorialSteps(session.kind)[session.stepIndex];
	if (!step) return undefined;
	if (step.id === 'move') {
		return {
			action: 'move',
			copy: 'Tap a pad or use the D-pad',
		} as const;
	}
	if (step.id === 'eat' || step.id === 'eatFirstNumber' || step.id === 'finishEquation') {
		return {
			action: 'eat',
			copy: 'Wait for the fly. Tap again or press EAT.',
		} as const;
	}
	return undefined;
};
