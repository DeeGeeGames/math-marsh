using CefSharp;
using Microsoft.Xna.Framework.Input;

namespace MathMarsh.ChromiumProbe;

// Use CEF's native input path for text entry and pointer debugging. Controller
// snapshots use the game's existing provider and never synthesize keyboard DOM events.
internal sealed class NativePointerKeyboard
{
	private KeyboardState previousKeyboard;
	private MouseState previousMouse;
	private bool focused;

	public void Update(IBrowserHost host, bool active, int width, int height, int clientWidth, int clientHeight)
	{
		if (focused != active)
		{
			if (!active)
			{
				foreach (var key in previousKeyboard.GetPressedKeys()) SendKey(host, key, KeyEventType.KeyUp, previousKeyboard);
				var released = new MouseEvent(previousMouse.X * width / Math.Max(1, clientWidth),
					previousMouse.Y * height / Math.Max(1, clientHeight), CefEventFlags.None);
				if (previousMouse.LeftButton == ButtonState.Pressed) host.SendMouseClickEvent(released, MouseButtonType.Left, true, 1);
				if (previousMouse.RightButton == ButtonState.Pressed) host.SendMouseClickEvent(released, MouseButtonType.Right, true, 1);
				if (previousMouse.MiddleButton == ButtonState.Pressed) host.SendMouseClickEvent(released, MouseButtonType.Middle, true, 1);
				previousKeyboard = default;
				previousMouse = default;
			}
			host.SetFocus(active);
			focused = active;
		}
		if (!active) return;
		var keyboard = Keyboard.GetState();
		foreach (var key in previousKeyboard.GetPressedKeys())
			if (keyboard.IsKeyUp(key)) SendKey(host, key, KeyEventType.KeyUp, keyboard);
		foreach (var key in keyboard.GetPressedKeys())
			if (previousKeyboard.IsKeyUp(key)) SendKey(host, key, KeyEventType.RawKeyDown, keyboard);
		previousKeyboard = keyboard;

		var mouse = Mouse.GetState();
		var position = new MouseEvent(
			mouse.X * width / Math.Max(1, clientWidth),
			mouse.Y * height / Math.Max(1, clientHeight),
			Modifiers(keyboard)
				| (mouse.LeftButton == ButtonState.Pressed ? CefEventFlags.LeftMouseButton : CefEventFlags.None)
				| (mouse.RightButton == ButtonState.Pressed ? CefEventFlags.RightMouseButton : CefEventFlags.None)
				| (mouse.MiddleButton == ButtonState.Pressed ? CefEventFlags.MiddleMouseButton : CefEventFlags.None));
		if (mouse.X != previousMouse.X || mouse.Y != previousMouse.Y)
			host.SendMouseMoveEvent(position, position.X < 0 || position.Y < 0 || position.X >= width || position.Y >= height);
		SendMouseButton(host, position, MouseButtonType.Left, previousMouse.LeftButton, mouse.LeftButton);
		SendMouseButton(host, position, MouseButtonType.Right, previousMouse.RightButton, mouse.RightButton);
		SendMouseButton(host, position, MouseButtonType.Middle, previousMouse.MiddleButton, mouse.MiddleButton);
		if (mouse.ScrollWheelValue != previousMouse.ScrollWheelValue)
			host.SendMouseWheelEvent(position, 0, mouse.ScrollWheelValue - previousMouse.ScrollWheelValue);
		previousMouse = mouse;
	}

	public void Text(IBrowserHost host, char character)
	{
		if (!focused) return;
		host.SendKeyEvent(new KeyEvent { Type = KeyEventType.Char, WindowsKeyCode = character, Modifiers = Modifiers(Keyboard.GetState()) });
	}

	private static void SendMouseButton(IBrowserHost host, MouseEvent position, MouseButtonType button,
		ButtonState previous, ButtonState current)
	{
		if (previous != current) host.SendMouseClickEvent(position, button, current == ButtonState.Released, 1);
	}

	private static void SendKey(IBrowserHost host, Keys key, KeyEventType type, KeyboardState keyboard)
	{
		host.SendKeyEvent(new KeyEvent { Type = type, WindowsKeyCode = (int)key, Modifiers = Modifiers(keyboard), IsSystemKey = keyboard.IsKeyDown(Keys.LeftAlt) || keyboard.IsKeyDown(Keys.RightAlt) });
	}

	private static CefEventFlags Modifiers(KeyboardState keyboard) =>
		(keyboard.IsKeyDown(Keys.LeftShift) || keyboard.IsKeyDown(Keys.RightShift) ? CefEventFlags.ShiftDown : CefEventFlags.None)
		| (keyboard.IsKeyDown(Keys.LeftControl) || keyboard.IsKeyDown(Keys.RightControl) ? CefEventFlags.ControlDown : CefEventFlags.None)
		| (keyboard.IsKeyDown(Keys.LeftAlt) || keyboard.IsKeyDown(Keys.RightAlt) ? CefEventFlags.AltDown : CefEventFlags.None);
}
