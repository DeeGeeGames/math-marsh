import { createNativeInput } from './input';

const native = createNativeInput();

declare global {
	interface Window {
		mathMarshNative: Pick<typeof native, 'receive' | 'status'>;
	}
}

// Loaded as a blocking classic script before the unchanged game module.
// Profile persistence remains this origin's localStorage in an isolated CEF
// cache. This is a local experiment, not Xbox user storage or Steam storage.
Object.defineProperty(window, 'mathMarshDesktop', {
	value: Object.freeze({ input: native.input }),
	configurable: false,
	writable: false,
});
Object.defineProperty(window, 'mathMarshNative', {
	value: Object.freeze({ receive: native.receive, status: native.status }),
	configurable: false,
	writable: false,
});
