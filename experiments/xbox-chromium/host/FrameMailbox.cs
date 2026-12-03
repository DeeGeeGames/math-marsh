using System.Runtime.InteropServices;

namespace MathMarsh.ChromiumProbe;

// CEF's buffer is valid only during Paint. Keep one latest frame and a reusable
// consumer buffer; never retain the native pointer or queue every paint.
internal sealed class FrameMailbox
{
	private readonly object gate = new();
	private readonly byte[] latest;
	private bool pending;
	private long received;

	public FrameMailbox(int width, int height)
	{
		latest = new byte[checked(width * height * 4)];
	}

	public long Received => Interlocked.Read(ref received);

	public void Publish(IntPtr bgra)
	{
		lock (gate)
		{
			Marshal.Copy(bgra, latest, 0, latest.Length);
			pending = true;
		}
		Interlocked.Increment(ref received);
	}

	public bool TryCopyRgba(byte[] destination)
	{
		lock (gate)
		{
			if (!pending) return false;
			Buffer.BlockCopy(latest, 0, destination, 0, latest.Length);
			pending = false;
		}
		// CEF uses BGRA; MonoGame SurfaceFormat.Color expects RGBA. The copied
		// alpha is premultiplied; SpriteBatch uses Opaque for the full game frame.
		for (var offset = 0; offset < destination.Length; offset += 4)
			(destination[offset], destination[offset + 2]) = (destination[offset + 2], destination[offset]);
		return true;
	}
}
