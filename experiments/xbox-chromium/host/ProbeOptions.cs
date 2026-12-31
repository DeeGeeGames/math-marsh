namespace MathMarsh.ChromiumProbe;

internal sealed record ProbeOptions(string WebRoot, int Width, int Height, int? SmokeSeconds, bool Jitless)
{
	public static ProbeOptions Parse(string[] args)
	{
		var webRoot = Path.Combine(AppContext.BaseDirectory, "web");
		var width = 1280;
		var height = 720;
		int? smokeSeconds = null;
		var jitless = false;
		for (var index = 0; index < args.Length; index++)
		{
			var option = args[index];
			if (option == "--jitless")
			{
				jitless = true;
				continue;
			}
			if (++index >= args.Length) throw new ArgumentException($"Missing value for {option}.");
			var value = args[index];
			switch (option)
			{
				case "--web-root": webRoot = value; break;
				case "--width": width = ParseNumber(value, 640, 3840, option); break;
				case "--height": height = ParseNumber(value, 360, 2160, option); break;
				case "--smoke-seconds": smokeSeconds = ParseNumber(value, 1, 3600, option); break;
				default: throw new ArgumentException($"Unknown option: {option}.");
			}
		}
		webRoot = Path.GetFullPath(webRoot);
		if (!File.Exists(Path.Combine(webRoot, "index.html")))
			throw new ArgumentException($"No index.html in {webRoot}. Build the isolated web bundle first.");
		return new ProbeOptions(webRoot, width, height, smokeSeconds, jitless);
	}

	private static int ParseNumber(string value, int minimum, int maximum, string name)
	{
		if (!int.TryParse(value, out var result) || result < minimum || result > maximum)
			throw new ArgumentException($"{name} must be an integer from {minimum} to {maximum}.");
		return result;
	}
}
