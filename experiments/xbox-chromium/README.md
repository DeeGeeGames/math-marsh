# MonoGame / Chromium Xbox investigation

This experiment hosts the existing Math Marsh browser game in a **Windows x64 MonoGame application** using CefSharp offscreen Chromium. It explores reuse of the game's HTML menus, Canvas 2D renderer, Web Audio, controller handling and local saves. All source and generated outputs live here; production game sources, Electron packaging and deployment workflows are unchanged.

**This is not an Xbox executable.** A successful desktop run does not establish that its browser runtime can be deployed to Xbox. Hardware testing comes after resolving the console runtime prerequisites below.

## What the prior investigation establishes

The [MonoCef example](https://github.com/fr0/MonoCef) demonstrates copying offscreen Chromium paints to a MonoGame texture. It is an old example, not a maintained packaging library or Xbox port. This implementation uses current NuGet packages directly: MonoGame WindowsDX 3.8.6.1 and CefSharp OffScreen.NETCore 156.0.300, with a checked-in package lock.

There are two distinct porting gaps, verified against public documentation in December 2026:

1. [CEF's public build targets](https://github.com/chromiumembedded/cef-project#requirements) cover desktop Windows, macOS and Linux. No Xbox/GDKX build or deployment example was identified. A desktop Windows DLL is not a console browser build.
2. [CefSharp uses C++/CLI](https://github.com/cefsharp/CefSharp). [Microsoft's MonoGame guide](https://learn.microsoft.com/en-us/gaming/gdk/docs/gdk-dev/pc-dev/tutorials/getting-started-with-monogame/gc-get-started-monogame?view=gdk-2610) distinguishes PC CoreCLR from Xbox NativeAOT; [NativeAOT excludes C++/CLI](https://learn.microsoft.com/en-us/dotnet/core/deploying/native-aot/#limitations-of-native-aot-deployment). Switching this project's target framework cannot supply an Xbox-compatible binding. A console browser port would also need an AOT-compatible boundary, such as an appropriate native C interface.

The [December 2 Xbox announcement](https://news.xbox.com/en-us/2026/12/02/making-easier-build-and-ship-games-xbox/) permits ID@Xbox developers to activate retail consoles as devkits. That is separate from the old UWP Dev Mode path and does not remove these software prerequisites. [MonoGame console repositories require verified developer access](https://docs.monogame.net/articles/console_access.html).

## Run the repeatable browser experiments

Requirements: the repository's Bun dependencies, Playwright Chromium, Node 26 for the browser harness, and .NET 10 SDK for the managed frame checks and native build. Commands run from the repository root:

```sh
bun install --frozen-lockfile
bunx playwright install chromium
bun run typecheck
bunx tsc --noEmit -p experiments/xbox-chromium/tsconfig.json
bun test experiments/xbox-chromium/web/input.test.ts
dotnet run --project experiments/xbox-chromium/checks/FrameTransport.csproj -c Release
bun experiments/xbox-chromium/build.ts
node experiments/xbox-chromium/probe.ts
```

The browser harness serves the bundled files through Playwright request interception at the same `https://math-marsh.invalid` origin used by CEF. It opens no game HTTP server. External requests fail. It runs 720p and 1080p journeys with normal V8 and with `--js-flags=--jitless`, including native-input snapshots, Arcade, Practice, pause/recovery, local profile persistence and browser/audio capabilities. Read the generated JSON for the exact assertions and observations. Screenshots, logs and other evidence stay under ignored `artifacts/`.

These are **Chromium browser experiments**, not execution of CefSharp, MonoGame, an Xbox simulator, or a performance forecast. Browser context storage transfer is not a CEF process-relaunch test. Nonzero OfflineAudioContext samples and running Web Audio graphs are not proof of audible output on a physical device. Frame scheduling numbers include the test machine and browser automation overhead.

[V8 documents interpreter-only execution](https://v8.dev/blog/jitless) for environments that restrict executable memory. The jitless experiment tests game compatibility with that mode; it neither establishes Xbox permissions nor solves the browser port.

## Build and run the Windows wrapper

```sh
bun experiments/xbox-chromium/package.ts
```

The packaging command builds the web content, publishes the Windows x64 host with its .NET runtime, and copies the web content beside the executable. It needs .NET 10 on `PATH`, or `MATH_MARSH_DOTNET` set to the SDK executable. The project enables cross-compilation from Linux; executing the result still requires Windows. Keep the entire output directory together, including CefSharp's browser subprocess and Chromium resources. Install the [Microsoft Visual C++ x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist) if required by the machine.

From `experiments/xbox-chromium/artifacts/windows-x64` on Windows:

```powershell
.\MathMarsh.ChromiumProbe.exe --smoke-seconds 30
.\MathMarsh.ChromiumProbe.exe --width 1920 --height 1080
.\MathMarsh.ChromiumProbe.exe --width 1920 --height 1080 --jitless
```

Without `--smoke-seconds`, close the window to exit. `--web-root PATH` selects a different trusted local bundle. The default is `web` beside the executable. The timed smoke mode checks loading, browser bridge availability and painted/uploaded frames and returns failure for recorded load, bridge or console errors. It does not replace playing through menus and a board.

Native controller snapshots support four slots and the standard 17-button mapping. The left and right sticks invert MonoGame's upward-positive Y to the browser convention. The bridge feeds the game's existing `mathMarshDesktop.input` provider and ECSpresso's `gamepad.poll` integration. It does not synthesize keyboard events or replace the browser's Gamepad API. Native keyboard/text and mouse forwarding support initial profile naming and desktop debugging; console on-screen keyboard integration remains future work.

The bridge validates every snapshot and expires it after 500 ms. Losing focus or losing the native message stream removes the controller from polling, so the existing controller recovery screen can pause play. Returning requires the game's neutral-and-confirm recovery flow. Only one JavaScript evaluation is in flight at a time; this bounds IPC queue growth but still needs latency measurement on Windows.

CEF loads local content at a stable HTTPS origin, blocks external page/resource navigation and popups, and uses `%LOCALAPPDATA%\MathMarshXboxProbe` for its cache and log. This is separate from browser and Steam profiles. Closing and relaunching on Windows must be checked for actual disk persistence. There is no Xbox account, cloud save, achievement or commerce integration.

Offscreen CEF mutes audio by default. The host calls [`EnableAudio()`](https://github.com/cefsharp/CefSharp/blob/cefsharp/156/CefSharp.OffScreen/CefSettings.cs) and explicitly permits autoplay for this trusted offline bundle because native controller IPC does not count as a browser user gesture. Verify music, effects and the low-time transition by listening on Windows before making any console audio claim.

## Rendering boundary and remaining experiments

CEF paint callbacks copy their temporary BGRA pixels into a bounded latest-frame buffer. The MonoGame thread takes a whole frame, converts it to RGBA, uploads a `Texture2D` and draws it. The portable managed check covers buffer lifetime, channel order and concurrent handoff. Actual native rendering, DPI behavior, text entry, controller feel, device loss and background/resume require Windows execution.

The host logs paint counts, texture uploads and input deliveries every five seconds. At 1080p a full frame is 8,294,400 bytes; one full-frame copy at 60 Hz moves roughly 498 MB/s. This path performs multiple copies plus a GPU upload. Measure native frame time and process-tree memory before considering shared-texture or dirty-region optimization. It is not intended as a final 4K renderer.

Before the first Series X build can be tested:

1. Obtain authorized GDKX and MonoGame console access and confirm retail-console activation instructions.
2. Identify or implement a console-capable Chromium/CEF build, covering platform APIs, rendering, audio, storage, browser subprocesses and executable-memory policy.
3. Replace CefSharp's incompatible C++/CLI binding with a supported NativeAOT boundary and connect it to the MonoGame console target.
4. Produce a real console package. Then test dashboard launch, the same controller/Arcade/Practice journey, audible music/effects, save/relaunch, account changes, disconnects and suspend/resume on hardware.

This experiment deliberately leaves those console services and packaging stages unresolved rather than providing placeholder Xbox targets that cannot run.
