using System.Diagnostics;
using System.Text.Json;
using CefSharp;
using CefSharp.OffScreen;
using Microsoft.Xna.Framework;
using Microsoft.Xna.Framework.Graphics;

namespace MathMarsh.ChromiumProbe;

internal sealed class ProbeGame : Game
{
	private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
	private readonly ProbeOptions options;
	private readonly GraphicsDeviceManager graphics;
	private readonly FrameMailbox frames;
	private readonly byte[] rgba;
	private readonly NativePointerKeyboard pointerKeyboard = new();
	private readonly Stopwatch clock = Stopwatch.StartNew();
	private ChromiumWebBrowser? browser;
	private Texture2D? texture;
	private SpriteBatch? sprites;
	private Task<JavascriptResponse>? inputDelivery;
	private int navigation;
	private int deliveryNavigation;
	private volatile bool mainFrameLoaded;
	private volatile bool loadFailed;
	private volatile bool bridgeVerified;
	private volatile bool gameReady;
	private bool bridgeFailed;
	private long sequence;
	private long uploaded;
	private int consoleErrors;
	private double nextInputSeconds;
	private double nextReportSeconds = 5;
	public bool Failed { get; private set; }

	public ProbeGame(ProbeOptions options)
	{
		this.options = options;
		graphics = new GraphicsDeviceManager(this)
		{
			PreferredBackBufferWidth = options.Width,
			PreferredBackBufferHeight = options.Height,
			SynchronizeWithVerticalRetrace = true,
		};
		frames = new FrameMailbox(options.Width, options.Height);
		rgba = new byte[checked(options.Width * options.Height * 4)];
		Window.Title = "Math Marsh — MonoGame / Chromium desktop experiment";
		Window.AllowUserResizing = false;
		IsMouseVisible = true;
		TargetElapsedTime = TimeSpan.FromSeconds(1.0 / 60);
		Window.TextInput += (_, args) =>
		{
			if (browser?.IsBrowserInitialized == true) pointerKeyboard.Text(browser.GetBrowserHost(), args.Character);
		};
	}

	protected override void LoadContent()
	{
		sprites = new SpriteBatch(GraphicsDevice);
		texture = new Texture2D(GraphicsDevice, options.Width, options.Height, false, SurfaceFormat.Color);
		browser = new ChromiumWebBrowser(RequestIsolation.StartUrl, automaticallyCreateBrowser: false)
		{
			Size = new System.Drawing.Size(options.Width, options.Height),
			RequestHandler = new RequestIsolation(message =>
			{
				loadFailed = true;
				Console.Error.WriteLine(message);
			}),
			LifeSpanHandler = new NoPopups(),
		};
		browser.Paint += (_, args) =>
		{
			args.Handled = true;
			if (!args.IsPopup && args.Width == options.Width && args.Height == options.Height)
				frames.Publish(args.BufferHandle);
		};
		browser.FrameLoadStart += (_, args) =>
		{
			if (!args.Frame.IsMain) return;
			mainFrameLoaded = false;
			bridgeVerified = false;
			gameReady = false;
			Interlocked.Increment(ref navigation);
		};
		browser.FrameLoadEnd += (_, args) =>
		{
			if (!args.Frame.IsMain) return;
			mainFrameLoaded = args.HttpStatusCode is >= 200 and < 400;
			if (!mainFrameLoaded) loadFailed = true;
			Console.WriteLine($"Main frame: {args.HttpStatusCode} {args.Url}");
		};
		browser.LoadError += (_, args) =>
		{
			if (args.ErrorCode == CefErrorCode.Aborted) return;
			loadFailed = true;
			Console.Error.WriteLine($"Load error: {args.ErrorCode} {args.FailedUrl}: {args.ErrorText}");
		};
		browser.ConsoleMessage += (_, args) =>
		{
			if (args.Level is LogSeverity.Error or LogSeverity.Fatal) Interlocked.Increment(ref consoleErrors);
			Console.WriteLine($"JS {args.Level}: {args.Message} ({args.Source}:{args.Line})");
		};
		using var windowInfo = new WindowInfo();
		windowInfo.SetAsWindowless(Window.Handle);
		using var browserSettings = new BrowserSettings { WindowlessFrameRate = 60 };
		browser.CreateBrowser(windowInfo, browserSettings);
	}

	protected override void Update(GameTime gameTime)
	{
		if (browser?.IsBrowserInitialized == true)
		{
			pointerKeyboard.Update(browser.GetBrowserHost(), IsActive, options.Width, options.Height,
				Window.ClientBounds.Width, Window.ClientBounds.Height);
			DeliverControllers();
		}
		if (clock.Elapsed.TotalSeconds >= nextReportSeconds)
		{
			Report();
			nextReportSeconds += 5;
		}
		if (options.SmokeSeconds is { } seconds && clock.Elapsed.TotalSeconds >= seconds)
		{
			Failed = !mainFrameLoaded || !bridgeVerified || !gameReady || frames.Received == 0 || uploaded == 0
				|| loadFailed || bridgeFailed || consoleErrors != 0;
			Report();
			Console.WriteLine(Failed ? "SMOKE FAIL" : "SMOKE PASS (desktop host only; controller feel and audible output still require observation)");
			Exit();
		}
		base.Update(gameTime);
	}

	private void DeliverControllers()
	{
		if (inputDelivery is { IsCompleted: true })
		{
			try
			{
				var response = inputDelivery.GetAwaiter().GetResult();
				if (deliveryNavigation == Volatile.Read(ref navigation))
				{
					if (response.Success && response.Result is string status && status is "ready" or "booting")
					{
						bridgeVerified = true;
						gameReady |= status == "ready";
					}
					else
					{
						bridgeFailed = true;
						Console.Error.WriteLine($"Native input bridge rejected delivery: {response.Message}");
					}
				}
			}
			catch (Exception error)
			{
				if (deliveryNavigation == Volatile.Read(ref navigation))
				{
					bridgeFailed = true;
					Console.Error.WriteLine($"Native input bridge: {error.Message}");
				}
			}
			inputDelivery = null;
		}
		if (inputDelivery != null || !mainFrameLoaded || browser?.CanExecuteJavascriptInMainFrame != true
			|| clock.Elapsed.TotalSeconds < nextInputSeconds) return;
		nextInputSeconds = clock.Elapsed.TotalSeconds + 1.0 / 30;
		var snapshot = ControllerSnapshot.Capture(++sequence, IsActive);
		var payload = JsonSerializer.Serialize(snapshot, JsonOptions);
		deliveryNavigation = Volatile.Read(ref navigation);
		// Only one evaluation may be in flight. Slow renderers skip samples instead
		// of accumulating delayed button presses; the web bridge expires stale input.
		inputDelivery = browser.EvaluateScriptAsync(
			$"(() => {{ if (window.mathMarshNative?.receive({payload}) !== true) return 'rejected'; "
			+ "return [...document.querySelectorAll('#main-menu, #player-setup-screen')].some(node => node.getClientRects().length > 0) ? 'ready' : 'booting'; })()",
			timeout: TimeSpan.FromSeconds(2));
	}

	protected override void Draw(GameTime gameTime)
	{
		GraphicsDevice.Clear(Color.Black);
		if (texture != null && sprites != null)
		{
			if (frames.TryCopyRgba(rgba))
			{
				texture.SetData(rgba);
				uploaded++;
			}
			if (uploaded > 0)
			{
				sprites.Begin(blendState: BlendState.Opaque, samplerState: SamplerState.LinearClamp);
				sprites.Draw(texture, GraphicsDevice.Viewport.Bounds, Color.White);
				sprites.End();
			}
		}
		base.Draw(gameTime);
	}

	private void Report() => Console.WriteLine(JsonSerializer.Serialize(new
	{
		elapsedSeconds = Math.Round(clock.Elapsed.TotalSeconds, 2),
		options.Width, options.Height,
		paintedFrames = frames.Received,
		uploadedFrames = uploaded,
		inputSnapshots = sequence,
		mainFrameLoaded, bridgeVerified, gameReady, loadFailed, bridgeFailed, consoleErrors,
	}, JsonOptions));

	protected override void UnloadContent()
	{
		ReleaseContent();
		base.UnloadContent();
	}

	protected override void Dispose(bool disposing)
	{
		if (disposing) ReleaseContent();
		base.Dispose(disposing);
	}

	private void ReleaseContent()
	{
		browser?.Dispose();
		browser = null;
		texture?.Dispose();
		texture = null;
		sprites?.Dispose();
		sprites = null;
	}
}
