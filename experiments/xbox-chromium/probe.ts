import assert from 'node:assert/strict';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type BrowserServer, type Page } from 'playwright';

if ('bun' in process.versions) throw new Error('Run this Playwright harness with Node 22.18+ or 24+: node experiments/xbox-chromium/probe.ts');

const origin = 'https://math-marsh.invalid';
const cases = [
	{ width: 1280, height: 720, jitless: false },
	{ width: 1920, height: 1080, jitless: false },
	{ width: 1280, height: 720, jitless: true },
	{ width: 1920, height: 1080, jitless: true },
];
const caseLabel = function ({ width, height, jitless }: typeof cases[number]): string {
	return `${width}x${height}-${jitless ? 'jitless' : 'normal'}`;
};
const selected = cases.filter(item => !process.env.PROBE_CASE || process.env.PROBE_CASE === caseLabel(item));
if (selected.length === 0) throw new Error(`Unknown PROBE_CASE: ${process.env.PROBE_CASE}`);
const experimentRoot = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(experimentRoot, 'artifacts/web');
const evidenceRoot = resolve(experimentRoot, 'artifacts/evidence');
await mkdir(evidenceRoot, { recursive: true });
await readFile(resolve(webRoot, 'index.html')); // Fail before launching if build was omitted.

type ControllerState = { slot: number; buttons: readonly number[]; axes: readonly number[]; connected: boolean; focused: boolean };
type ProbeController = {
	set: (next: Partial<ControllerState>) => void;
	enable: (enabled: boolean) => void;
	stop: () => void;
};
declare global {
	interface Window { mathMarshProbeController?: ProbeController }
}

const installController = async function (page: Page): Promise<void> {
	await page.evaluate(function () {
		window.mathMarshProbeController?.stop();
		let sequence = 0;
		let enabled = true;
		let state: ControllerState = { slot: 0, buttons: [], axes: [0, 0, 0, 0], connected: true, focused: true };
		const send = function (): void {
			if (!enabled) return;
			window.mathMarshNative.receive({ sequence: sequence++, focused: state.focused, controllers: state.connected ? [{
				kind: 'gamepad', id: `monogame:${state.slot}`,
				buttons: Array.from({ length: 17 }, (_, button) => ({ pressed: state.buttons.includes(button), value: state.buttons.includes(button) ? 1 : 0 })),
				axes: state.axes,
			}] : [] });
		};
		const heartbeat = window.setInterval(send, 50);
		window.mathMarshProbeController = {
			set: function (next) { state = { ...state, ...next }; send(); },
			enable: function (next) { enabled = next; send(); },
			stop: () => window.clearInterval(heartbeat),
		};
		send();
	});
	await page.waitForTimeout(100);
};

const setController = async function (page: Page, next: Partial<ControllerState>): Promise<void> {
	await page.evaluate(next => window.mathMarshProbeController?.set(next), next);
	await page.waitForTimeout(100);
};

const pulse = async function (page: Page, button: number): Promise<void> {
	await setController(page, { buttons: [button] });
	await setController(page, { buttons: [] });
};

const skipSplash = async function (page: Page): Promise<void> {
	await page.getByText('A game by', { exact: true }).waitFor();
	await pulse(page, 0);
	await page.getByText('Built with', { exact: true }).waitFor();
	await pulse(page, 0);
};

const routeBundle = async function (context: BrowserContext, failures: string[], loaded: Set<string>): Promise<void> {
	await context.route('**/*', async function (route) {
		const url = new URL(route.request().url());
		if (url.origin !== origin) {
			failures.push(`External request: ${url.href}`);
			await route.abort('blockedbyclient');
			return;
		}
		const path = resolve(webRoot, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
		if (!path.startsWith(`${webRoot}${sep}`)) throw new Error('Invalid bundle path');
		if (!await stat(path).then(file => file.isFile(), () => false)) {
			failures.push(`Missing bundled file: ${url.pathname}`);
			await route.fulfill({ status: 404, body: 'Not found' });
			return;
		}
		loaded.add(url.pathname);
		await route.fulfill({ status: 200, path });
	});
};

const observePage = function (page: Page, failures: string[]): void {
	page.setDefaultTimeout(12000);
	page.on('pageerror', error => failures.push(`Page error: ${error.message}`));
	page.on('console', message => { if (message.type() === 'error') failures.push(`Console error: ${message.text()}`); });
};

const within = async function <T>(operation: Promise<T>, milliseconds: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([operation, new Promise<never>((_resolve, reject) => {
			timer = setTimeout(() => reject(new Error(`Operation exceeded ${milliseconds}ms`)), milliseconds);
		})]);
	} finally { if (timer !== undefined) clearTimeout(timer); }
};

const record = function (value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
};

const summarizeGameAudio = function (events: readonly { event: string; payload: unknown }[]) {
	const contextStates = new Map<string, string>();
	const nodeTypes = new Set<string>();
	for (const { event, payload } of events) {
		if (!record(payload)) continue;
		if ((event === 'contextCreated' || event === 'contextChanged') && record(payload.context)
			&& payload.context.contextType === 'realtime' && typeof payload.context.contextId === 'string'
			&& typeof payload.context.contextState === 'string') {
			contextStates.set(payload.context.contextId, payload.context.contextState);
		}
		if (event === 'audioNodeCreated' && record(payload.node) && typeof payload.node.nodeType === 'string') {
			nodeTypes.add(payload.node.nodeType);
		}
	}
	return { realtimeContextStates: [...contextStates.values()], nodeTypes: [...nodeTypes].sort() };
};

const checkCanvas = async function (page: Page) {
	const handle = await page.waitForFunction(function () {
		const canvas = document.querySelector('#game-canvas');
		if (!(canvas instanceof HTMLCanvasElement)) return false;
		const context = canvas.getContext('2d');
		if (!context) return false;
		const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
		const colors = new Set<number>();
		for (let index = 0; index < pixels.length; index += 400) {
			const r = pixels[index], g = pixels[index + 1], b = pixels[index + 2];
			if (r !== undefined && g !== undefined && b !== undefined) colors.add(r * 0x10000 + g * 0x100 + b);
		}
		return colors.size > 16 ? { width: canvas.width, height: canvas.height, sampledColors: colors.size } : false;
	});
	try {
		const result = await handle.jsonValue();
		if (!result) throw new Error('Game canvas did not paint');
		return result;
	} finally { await handle.dispose(); }
};

const audioProbe = async function (page: Page) {
	return page.evaluate(async function () {
		const offline = new OfflineAudioContext(1, 2400, 48000);
		const oscillator = offline.createOscillator();
		const filter = offline.createBiquadFilter();
		const gain = offline.createGain();
		oscillator.frequency.value = 440;
		filter.type = 'lowpass';
		filter.frequency.value = 1200;
		gain.gain.value = 0.1;
		oscillator.connect(filter).connect(gain).connect(offline.destination);
		oscillator.start();
		oscillator.stop(0.04);
		const rendered = await offline.startRendering();
		const samples = rendered.getChannelData(0);
		let energy = 0;
		for (const sample of samples) energy += sample * sample;
		const realtime = new AudioContext();
		try {
			await realtime.resume();
			return { sampleRate: rendered.sampleRate, sampleCount: samples.length, rms: Math.sqrt(energy / samples.length), realtimeState: realtime.state };
		} finally { await realtime.close(); }
	});
};

const run = async function (width: number, height: number, jitless: boolean) {
	const label = `${width}x${height}-${jitless ? 'jitless' : 'normal'}`;
	const directory = resolve(evidenceRoot, label);
	await mkdir(directory, { recursive: true });
	await rm(resolve(directory, 'failure.png'), { force: true });
	const failures: string[] = [];
	const loaded = new Set<string>();
	const audioEvents: { event: string; payload: unknown }[] = [];
	const args = ['--autoplay-policy=no-user-gesture-required', ...(jitless ? ['--js-flags=--jitless'] : [])];
	let browser: Browser | undefined;
	let server: BrowserServer | undefined;
	let context: BrowserContext | undefined;
	let page: Page | undefined;
	try {
		server = await chromium.launchServer({ headless: true, args, ignoreDefaultArgs: ['--mute-audio'], host: '127.0.0.1' });
		browser = await chromium.connect(server.wsEndpoint(), { timeout: 10000 });
		context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
		await routeBundle(context, failures, loaded);
		page = await context.newPage();
		observePage(page, failures);
		const cdp = await context.newCDPSession(page);
		await cdp.send('WebAudio.enable');
		for (const event of ['contextCreated', 'contextChanged', 'contextWillBeDestroyed', 'audioNodeCreated'] as const) {
			cdp.on(`WebAudio.${event}`, (payload: unknown) => audioEvents.push({ event, payload }));
		}
		const started = performance.now();
		await page.goto(`${origin}/index.html`, { waitUntil: 'domcontentloaded' });
		await installController(page);
		await skipSplash(page);
		await page.getByRole('dialog', { name: 'Who’s playing?' }).waitFor();
		await page.getByLabel('Player name', { exact: true }).fill('Xbox Probe');
		await page.getByRole('button', { name: 'Continue', exact: true }).click();
		await page.getByRole('button', { name: 'Arcade', exact: true }).waitFor();
		const titleReadyMs = performance.now() - started;
		await pulse(page, 2); // Acquire native input without activating a menu action.
		await pulse(page, 13);
		assert.equal(await page.getByRole('button', { name: 'Practice', exact: true }).evaluate(element => element === document.activeElement), true);
		await pulse(page, 12);
		await page.screenshot({ path: resolve(directory, 'title.png') });
		await pulse(page, 0);
		await page.getByRole('heading', { name: 'Pick your math', exact: true }).waitFor();
		await pulse(page, 13); // Back -> Addition.
		await pulse(page, 0);
		await pulse(page, 13);
		await pulse(page, 13);
		await pulse(page, 15);
		assert.equal(await page.locator('[data-next-to-pond]').evaluate(element => element === document.activeElement), true);
		await pulse(page, 0);
		await pulse(page, 0); // Easy pond.
		for (let step = 0; step < 4; step++) {
			if (await page.locator('[data-open-difficulty-help]').evaluate(element => element === document.activeElement)) break;
			await pulse(page, 13);
		}
		await pulse(page, 15);
		assert.equal(await page.locator('[data-play-selected]').evaluate(element => element === document.activeElement), true);
		await pulse(page, 0);
		await page.getByRole('button', { name: 'Skip and Play', exact: true }).waitFor();
		await pulse(page, 15);
		await pulse(page, 0);
		await page.locator('#game-canvas').waitFor({ state: 'visible' });
		await page.waitForTimeout(250);
		const canvas = await checkCanvas(page);
		assert.ok(canvas.sampledColors > 16, 'Game canvas is blank or nearly uniform');
		await setController(page, { axes: [1, 0, 0, 0] });
		await setController(page, { axes: [0, 0, 0, 0] });
		await pulse(page, 0);
		await page.screenshot({ path: resolve(directory, 'arcade.png') });
		await pulse(page, 9);
		await page.locator('#pause-screen').waitFor({ state: 'visible' });
		await pulse(page, 0);
		await page.locator('#pause-screen').waitFor({ state: 'hidden' });
		await setController(page, { connected: false });
		await page.locator('#controller-recovery-screen').waitFor({ state: 'visible' });
		const frozenTimer = await page.locator('#time-display').textContent();
		await page.waitForTimeout(1100);
		assert.equal(await page.locator('#time-display').textContent(), frozenTimer);
		await setController(page, { connected: true, slot: 1, buttons: [0], axes: [1, 0, 0, 0] });
		assert.equal(await page.locator('#controller-recovery-screen').isVisible(), true);
		await setController(page, { buttons: [], axes: [0, 0, 0, 0] });
		await pulse(page, 0);
		await page.locator('#controller-recovery-screen').waitFor({ state: 'hidden' });
		// Lost IPC must release controls and enter the existing recovery flow.
		await page.evaluate(() => window.mathMarshProbeController?.enable(false));
		await page.locator('#controller-recovery-screen').waitFor({ state: 'visible' });
		await page.screenshot({ path: resolve(directory, 'recovery.png') });
		await page.evaluate(() => window.mathMarshProbeController?.enable(true));
		await pulse(page, 2);
		await pulse(page, 0);
		await page.locator('#controller-recovery-screen').waitFor({ state: 'hidden' });
		await setController(page, { focused: false });
		await page.locator('#controller-recovery-screen').waitFor({ state: 'visible' });
		await setController(page, { focused: true, slot: 3 });
		await pulse(page, 2); // Select the replacement device, then release to neutral.
		await pulse(page, 0);
		await page.locator('#controller-recovery-screen').waitFor({ state: 'hidden' });
		await pulse(page, 9);
		await page.locator('#quit-to-menu-btn').click();
		await page.getByRole('button', { name: 'Practice', exact: true }).click();
		await page.locator('[data-practice-operation="add"]').click();
		await page.locator('[data-practice-topic]').first().click();
		await page.locator('[data-practice-start]').click();
		await page.locator('#game-canvas').waitFor({ state: 'visible' });
		assert.ok((await checkCanvas(page)).sampledColors > 16);
		await page.screenshot({ path: resolve(directory, 'practice.png') });
		const capabilities = await page.evaluate(function () {
			return { roundRect: typeof CanvasRenderingContext2D.prototype.roundRect === 'function', secureContext: isSecureContext,
				loadedImages: Array.from(document.images).filter(image => image.complete && image.naturalWidth > 0).length,
				brokenImages: Array.from(document.images).filter(image => !image.complete || image.naturalWidth === 0).map(image => image.src),
				canvas2d: document.createElement('canvas').getContext('2d') !== null };
		});
		assert.equal(capabilities.roundRect, true);
		assert.equal(capabilities.secureContext, true);
		assert.deepEqual(capabilities.brokenImages, []);
		const actualGameAudioEvents = [...audioEvents];
		const actualGameAudio = summarizeGameAudio(actualGameAudioEvents);
		assert.ok(actualGameAudio.realtimeContextStates.includes('running'), 'Game audio context is not running');
		assert.ok(actualGameAudio.nodeTypes.includes('Oscillator') && actualGameAudio.nodeTypes.includes('Gain'), 'Game produced no synthesized audio graph');
		const audio = await audioProbe(page);
		assert.ok(audio.rms > 0.001);
		assert.equal(audio.realtimeState, 'running');
		const scheduling = await page.evaluate(async function () {
			const intervals: number[] = [];
			let last = performance.now();
			for (let index = 0; index < 120; index++) {
				const now = await new Promise<number>(resolve => requestAnimationFrame(resolve));
				if (index > 0) intervals.push(now - last);
				last = now;
			}
			intervals.sort((a, b) => a - b);
			return { samples: intervals.length, medianMs: intervals[Math.floor(intervals.length / 2)], p95Ms: intervals[Math.floor(intervals.length * 0.95)] };
		});
		await page.reload();
		await installController(page);
		await skipSplash(page);
		await page.getByRole('button', { name: 'Active player Xbox Probe. Open player roster', exact: true }).waitFor();
		const storageState = await context.storageState();
		await page.evaluate(() => window.mathMarshProbeController?.stop());
		await within(context.close(), 5000);
		context = await browser.newContext({ viewport: { width, height }, storageState, serviceWorkers: 'block' });
		await routeBundle(context, failures, loaded);
		page = await context.newPage();
		observePage(page, failures);
		await page.goto(`${origin}/index.html`, { waitUntil: 'domcontentloaded' });
		await installController(page);
		await skipSplash(page);
		await page.getByRole('button', { name: 'Active player Xbox Probe. Open player roster', exact: true }).waitFor();
		assert.deepEqual(failures, []);
		const report = { label, passed: true, browserVersion: browser.version(), args, titleReadyMs, canvas, capabilities, audio,
			scheduling, loadedAssets: [...loaded].sort(), actualGameAudio, actualGameAudioEvents,
			journey: ['fresh profile', 'native menu navigation', 'native Arcade setup', 'Arcade Canvas rendering', 'native pause/resume', 'disconnect freezes timer', 'held reconnect neutral gate', 'stale IPC recovery', 'native focus-loss recovery', 'Practice launch', 'reload profile', 'new context storageState profile'],
			limitations: ['Chromium browser runtime, not CEF or MonoGame execution', 'No physical gamepad, speaker or Xbox', 'requestAnimationFrame timings are local diagnostics, not console performance', 'storageState transfer does not prove CEF disk persistence', 'Practice setup uses pointer input'] };
		await writeFile(resolve(directory, 'report.json'), JSON.stringify(report, null, 2));
		return { label, passed: true, browserVersion: report.browserVersion, audioRms: audio.rms, scheduling, assets: loaded.size };
	} catch (error) {
		if (page && !page.isClosed()) await page.screenshot({ path: resolve(directory, 'failure.png') }).catch(() => {});
		const result = { label, passed: false, error: error instanceof Error ? error.stack : String(error), failures };
		await writeFile(resolve(directory, 'report.json'), JSON.stringify(result, null, 2));
		return result;
	} finally {
		try {
			if (server) await within(server.close(), 5000);
		} catch {
			// Own the exact browser process through Playwright; never kill shared
			// browsers or match process names when a crashed renderer stalls close.
			if (server) await within(server.kill(), 5000);
		}
		if (browser) await within(browser.close(), 5000);
	}
};

const results = [];
for (const { width, height, jitless } of selected) {
	const result = await run(width, height, jitless);
	results.push(result);
	console.log(JSON.stringify(result));
}
await writeFile(resolve(evidenceRoot, 'summary.json'), JSON.stringify(results, null, 2));
if (results.some(result => !result.passed)) process.exitCode = 1;
