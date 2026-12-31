import type { DesktopController, DesktopInputController } from '../../../src/platform/desktop';

type NativeGamepad = Extract<DesktopController, { kind: 'gamepad' }>;
type NativeFrame = {
	sequence: number;
	focused: boolean;
	controllers: readonly NativeGamepad[];
};

const record = function (value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
};

const gamepad = function (value: unknown): value is NativeGamepad {
	return record(value) && value.kind === 'gamepad'
		&& typeof value.id === 'string' && /^monogame:[0-3]$/.test(value.id)
		&& Array.isArray(value.buttons) && value.buttons.length === 17
		&& value.buttons.every((button: unknown) => record(button)
			&& typeof button.pressed === 'boolean'
			&& typeof button.value === 'number' && Number.isFinite(button.value)
			&& button.value >= 0 && button.value <= 1)
		&& Array.isArray(value.axes) && value.axes.length === 4
		&& value.axes.every((axis: unknown) => typeof axis === 'number'
			&& Number.isFinite(axis) && axis >= -1 && axis <= 1);
};

const frame = function (value: unknown): value is NativeFrame {
	return record(value) && typeof value.sequence === 'number'
		&& Number.isSafeInteger(value.sequence) && value.sequence >= 0
		&& typeof value.focused === 'boolean'
		&& Array.isArray(value.controllers) && value.controllers.length <= 4
		&& value.controllers.every(gamepad)
		&& new Set(value.controllers.map(controller => controller.id)).size === value.controllers.length;
};

// This feeds the existing desktop provider -> ECSpresso gamepad.poll path.
// Expiring an interrupted IPC stream prevents a held button persisting forever.
export const createNativeInput = function (now: () => number = () => performance.now()) {
	let sequence = -1;
	let receivedAt = -Infinity;
	let controllers: readonly NativeGamepad[] = [];
	let context: 'menu' | 'gameplay' = 'menu';
	const receive = function (value: unknown): boolean {
		if (!frame(value) || value.sequence <= sequence) return false;
		sequence = value.sequence;
		receivedAt = now();
		controllers = value.focused ? value.controllers.map(controller => ({
			...controller,
			buttons: controller.buttons.map(button => ({ ...button })),
			axes: [...controller.axes],
		})) : [];
		return true;
	};
	const input: DesktopInputController = {
		// Always own input in this host, including zero attached devices. Falling
		// back to Chromium would enumerate the same physical controller twice.
		snapshot: () => ({ available: true, controllers: now() - receivedAt < 500 ? controllers : [] }),
		setContext: next => { context = next; },
	};
	return { input, receive, status: () => ({ sequence, ageMs: now() - receivedAt, context }) };
};
