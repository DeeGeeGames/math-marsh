using CefSharp;
using CefSharp.OffScreen;
using CefSharp.SchemeHandler;

namespace MathMarsh.ChromiumProbe;

internal static class Program
{
	[STAThread]
	private static int Main(string[] args)
	{
		if (args.Contains("--help"))
		{
			Console.WriteLine("Windows desktop experiment; this is not an Xbox executable.");
			Console.WriteLine("--web-root PATH --width 1280 --height 720 --smoke-seconds 30 --jitless");
			return 0;
		}
		var initialized = false;
		try
		{
			if (!OperatingSystem.IsWindows()) throw new PlatformNotSupportedException("This CEF/MonoGame host requires Windows x64.");
			var options = ProbeOptions.Parse(args);
			using var instance = new Mutex(false, "Local\\DeeGeeGames.MathMarshChromiumProbe");
			var ownsMutex = false;
			try
			{
				try { ownsMutex = instance.WaitOne(0); }
				catch (AbandonedMutexException) { ownsMutex = true; }
				if (!ownsMutex) throw new InvalidOperationException("The probe is already running; close it before reusing its browser profile.");
				var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MathMarshXboxProbe");
				Directory.CreateDirectory(profile);
				using var settings = new CefSettings
				{
					RootCachePath = profile,
					CachePath = Path.Combine(profile, "cache"),
					LogFile = Path.Combine(profile, "cef.log"),
					WindowlessRenderingEnabled = true,
					MultiThreadedMessageLoop = true,
				};
				settings.EnableAudio();
				// Native gamepad IPC is not browser user activation. Only this trusted,
				// offline experiment permits synthesized game audio without a DOM gesture.
				settings.CefCommandLineArgs["autoplay-policy"] = "no-user-gesture-required";
				if (options.Jitless) settings.CefCommandLineArgs["js-flags"] = "--jitless";
				Cef.EnableWaitForBrowsersToClose();
				// Keep initialization and shutdown on this STA thread. CEF's separate
				// UI thread completes the request-context task before scheme registration.
				var initialization = Cef.InitializeAsync(settings);
				initialized = Cef.IsInitialized == true;
				if (!initialization.WaitAsync(TimeSpan.FromSeconds(30)).GetAwaiter().GetResult())
					throw new InvalidOperationException("CEF initialization failed. Inspect cef.log in the probe profile directory.");
				using var requestContext = Cef.GetGlobalRequestContext();
				if (!requestContext.RegisterSchemeHandlerFactory("https", RequestIsolation.Host,
					new FolderSchemeHandlerFactory(options.WebRoot, "https", RequestIsolation.Host)))
					throw new InvalidOperationException("Could not register the local game origin.");
				Console.WriteLine($"Windows desktop probe: CEF {Cef.CefVersion}; Chromium {Cef.ChromiumVersion}");
				Console.WriteLine($"Web root: {options.WebRoot}; profile: {profile}; jitless: {options.Jitless}");
				using var game = new ProbeGame(options);
				game.Run();
				return game.Failed ? 1 : 0;
			}
			finally
			{
				if (initialized)
				{
					Cef.WaitForBrowsersToClose();
					Cef.Shutdown();
				}
				if (ownsMutex) instance.ReleaseMutex();
			}
		}
		catch (Exception error)
		{
			Console.Error.WriteLine(error);
			return 1;
		}
	}
}
