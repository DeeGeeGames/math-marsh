import { expect, test } from 'bun:test';
import { createNativeInput } from './input';
import { createDesktopInputProvider } from '../../../src/platform/steamInput';

const pad = function (slot: number) {
	return {
		kind: 'gamepad', id: `monogame:${slot}`,
		buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: index === 0, value: index === 0 ? 1 : 0 })),
		axes: [0.5, -0.5, 0, 0],
	};
};

test('native input reaches the existing provider and expires rather than holding controls after IPC loss', () => {
	let time = 0;
	const native = createNativeInput(() => time);
	const provider = createDesktopInputProvider(() => native.input, () => { throw new Error('Duplicate browser polling'); });
	expect(native.receive({ sequence: 0, focused: true, controllers: [pad(2)] })).toBe(true);
	expect(provider.poll()[0]?.id).toBe('desktop:monogame:2');
	expect(provider.poll()[0]?.buttons[0]?.pressed).toBe(true);
	time = 500;
	expect(provider.poll().every(device => device === null)).toBe(true);
	expect(native.receive({ sequence: 1, focused: true, controllers: [pad(2)] })).toBe(true);
	expect(provider.poll()[0]?.axes).toEqual([0.5, -0.5, 0, 0]);
	expect(native.receive({ sequence: 2, focused: false, controllers: [pad(2)] })).toBe(true);
	expect(provider.poll().every(device => device === null)).toBe(true);
});

test('malformed, duplicate and stale native frames cannot renew a held input', () => {
	let time = 0;
	const native = createNativeInput(() => time);
	const controller = pad(0);
	expect(native.receive({ sequence: 3, focused: true, controllers: [controller] })).toBe(true);
	controller.axes[0] = 999;
	const stored = native.input.snapshot().controllers[0];
	expect(stored?.kind === 'gamepad' ? stored.axes[0] : undefined).toBe(0.5);
	const invalid: readonly unknown[] = [
		null,
		{ sequence: 3, focused: true, controllers: [pad(0)] },
		{ sequence: 2, focused: true, controllers: [pad(0)] },
		{ sequence: 4, focused: true, controllers: [pad(0), pad(0)] },
		{ sequence: 4, focused: true, controllers: [pad(4)] },
		{ sequence: 4, focused: true, controllers: [controller] },
		{ sequence: 4, focused: true, controllers: [{ ...pad(0), buttons: [] }] },
		{ sequence: 4, focused: true, controllers: [{ ...pad(0), axes: [NaN, 0, 0, 0] }] },
	];
	time = 450;
	for (const value of invalid) expect(native.receive(value)).toBe(false);
	time = 500;
	expect(native.input.snapshot()).toEqual({ available: true, controllers: [] });
});
