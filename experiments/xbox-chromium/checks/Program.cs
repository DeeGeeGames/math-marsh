using System.Runtime.InteropServices;
using MathMarsh.ChromiumProbe;

// Runs the actual managed transport on Linux too. Protects the native callback
// lifetime, color conversion and whole-frame handoff, not CEF or GPU behavior.
var mailbox = new FrameMailbox(2, 1);
var destination = new byte[8];
var pointer = Marshal.AllocHGlobal(8);
try
{
	if (mailbox.TryCopyRgba(destination)) throw new Exception("Unpublished frame became visible.");
	Marshal.Copy(new byte[] { 1, 2, 3, 255, 4, 5, 6, 128 }, 0, pointer, 8);
	mailbox.Publish(pointer);
	// CEF may reuse its memory as soon as the paint callback returns.
	Marshal.Copy(new byte[8], 0, pointer, 8);
	if (!mailbox.TryCopyRgba(destination)
		|| !destination.SequenceEqual(new byte[] { 3, 2, 1, 255, 6, 5, 4, 128 }))
		throw new Exception("Paint lifetime or BGRA conversion is incorrect.");
	if (mailbox.TryCopyRgba(destination)) throw new Exception("Consumed frame replayed.");

	var writer = Task.Run(() =>
	{
		for (var index = 1; index <= 2_000; index++)
		{
			var value = (byte)(index % 251);
			Marshal.Copy(Enumerable.Repeat(value, 8).ToArray(), 0, pointer, 8);
			mailbox.Publish(pointer);
		}
	});
	var torn = false;
	while (!writer.IsCompleted)
	{
		if (mailbox.TryCopyRgba(destination) && destination.Any(value => value != destination[0]))
			torn = true;
		Thread.Yield();
	}
	await writer;
	if (torn) throw new Exception("Concurrent paint produced a torn frame.");
	mailbox.TryCopyRgba(destination);
	if (mailbox.Received != 2_001 || destination.Any(value => value != 2_000 % 251))
		throw new Exception("The mailbox did not retain the latest complete frame.");
	Console.WriteLine("PASS: paint lifetime, BGRA/RGBA conversion, single consumption, concurrent latest-frame handoff.");
}
finally
{
	Marshal.FreeHGlobal(pointer);
}
