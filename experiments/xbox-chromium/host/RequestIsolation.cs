using CefSharp;
using CefSharp.Handler;

namespace MathMarsh.ChromiumProbe;

internal sealed class RequestIsolation : RequestHandler
{
	private readonly Action<string> failed;
	public const string Host = "math-marsh.invalid";
	public const string StartUrl = "https://" + Host + "/index.html";

	public RequestIsolation(Action<string> failed) => this.failed = failed;

	private static bool IsGameUrl(string value) =>
		Uri.TryCreate(value, UriKind.Absolute, out var url)
		&& url.Scheme == "https" && url.Host == Host && url.IsDefaultPort && url.UserInfo.Length == 0;

	protected override bool OnBeforeBrowse(IWebBrowser chromiumWebBrowser, IBrowser browser, IFrame frame,
		IRequest request, bool userGesture, bool isRedirect) => !IsGameUrl(request.Url);

	protected override IResourceRequestHandler GetResourceRequestHandler(IWebBrowser chromiumWebBrowser,
		IBrowser browser, IFrame frame, IRequest request, bool isNavigation, bool isDownload,
		string requestInitiator, ref bool disableDefaultHandling) => new LocalResources(failed);

	protected override void OnRenderProcessTerminated(IWebBrowser chromiumWebBrowser, IBrowser browser,
		CefTerminationStatus status, int errorCode, string errorString) =>
		failed($"Browser renderer terminated: {status} ({errorCode}): {errorString}");

	private sealed class LocalResources : ResourceRequestHandler
	{
		private readonly Action<string> failed;
		public LocalResources(Action<string> failed) => this.failed = failed;

		protected override CefReturnValue OnBeforeResourceLoad(IWebBrowser chromiumWebBrowser, IBrowser browser,
			IFrame frame, IRequest request, IRequestCallback callback) =>
			IsGameUrl(request.Url) || request.Url.StartsWith("data:", StringComparison.OrdinalIgnoreCase)
				? CefReturnValue.Continue : CefReturnValue.Cancel;

		protected override void OnResourceLoadComplete(IWebBrowser chromiumWebBrowser, IBrowser browser,
			IFrame frame, IRequest request, IResponse response, UrlRequestStatus status, long receivedContentLength)
		{
			if (IsGameUrl(request.Url) && (status == UrlRequestStatus.Failed || response.StatusCode >= 400))
				failed($"Game resource failed: {status} HTTP {response.StatusCode} {request.Url}");
		}
	}
}

internal sealed class NoPopups : LifeSpanHandler
{
	// Offscreen browsers have no CEF-owned top-level window to notify on close.
	protected override bool DoClose(IWebBrowser chromiumWebBrowser, IBrowser browser) => false;

	protected override bool OnBeforePopup(IWebBrowser chromiumWebBrowser, IBrowser browser, IFrame frame,
		string targetUrl, string targetFrameName, WindowOpenDisposition targetDisposition, bool userGesture,
		IPopupFeatures popupFeatures, IWindowInfo windowInfo, IBrowserSettings browserSettings,
		ref bool noJavascriptAccess, out IWebBrowser newBrowser)
	{
		newBrowser = null!;
		return true;
	}
}
