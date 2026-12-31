using Microsoft.Xna.Framework;
using Microsoft.Xna.Framework.Input;

namespace MathMarsh.ChromiumProbe;

internal sealed record ControllerButton(bool Pressed, float Value);
internal sealed record NativeController(string Kind, string Id, ControllerButton[] Buttons, float[] Axes);
internal sealed record ControllerSnapshot(long Sequence, NativeController[] Controllers, bool Focused)
{
	public static ControllerSnapshot Capture(long sequence, bool focused)
	{
		var controllers = new List<NativeController>(4);
		for (var slot = 0; slot < 4; slot++)
		{
			var state = GamePad.GetState((PlayerIndex)slot, GamePadDeadZone.None);
			if (!state.IsConnected) continue;
			var pad = focused ? state : default;
			ControllerButton Button(Buttons button) => new(pad.IsButtonDown(button), pad.IsButtonDown(button) ? 1 : 0);
			ControllerButton Trigger(float value) => new(value > 0.5f, value);
			controllers.Add(new NativeController("gamepad", $"monogame:{slot}",
			[
				Button(Buttons.A), Button(Buttons.B), Button(Buttons.X), Button(Buttons.Y),
				Button(Buttons.LeftShoulder), Button(Buttons.RightShoulder),
				Trigger(pad.Triggers.Left), Trigger(pad.Triggers.Right),
				Button(Buttons.Back), Button(Buttons.Start), Button(Buttons.LeftStick), Button(Buttons.RightStick),
				Button(Buttons.DPadUp), Button(Buttons.DPadDown), Button(Buttons.DPadLeft), Button(Buttons.DPadRight),
				new ControllerButton(false, 0), // Guide belongs to the OS, not the game.
			],
			[pad.ThumbSticks.Left.X, -pad.ThumbSticks.Left.Y, pad.ThumbSticks.Right.X, -pad.ThumbSticks.Right.Y]));
		}
		return new ControllerSnapshot(sequence, controllers.ToArray(), focused);
	}
}
