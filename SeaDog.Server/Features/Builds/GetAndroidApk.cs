using System.Net;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Builds;

public static class GetAndroidApk
{
    public const string GitHubClient = "github";

    /// <param name="Url">A signed GitHub download link, valid for a few minutes and usable without a token.</param>
    public record Response(string Url);

    record Release(Asset[] Assets);
    record Asset(long Id, string Name);

    // ponytail: the APK workflow finishes a few minutes after the server deploys, so an early tap gets the previous build; tag releases by build number if that bites.
    [Authorize]
    [WolverineGet("/api/app/android-apk")]
    public static async Task<IResult> Handle(IHttpClientFactory factory, CancellationToken ct)
    {
        var github = factory.CreateClient(GitHubClient);

        using var releaseResponse = await github.GetAsync("releases/tags/android", ct);
        if (!releaseResponse.IsSuccessStatusCode) return Results.Problem("No Android build has been published yet.", statusCode: 404);
        var release = await releaseResponse.Content.ReadFromJsonAsync<Release>(ct);
        var apk = release?.Assets.FirstOrDefault(a => a.Name.EndsWith(".apk", StringComparison.OrdinalIgnoreCase));
        if (apk is null) return Results.Problem("No Android build has been published yet.", statusCode: 404);

        using var request = new HttpRequestMessage(HttpMethod.Get, $"releases/assets/{apk.Id}");
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/octet-stream"));
        using var download = await github.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (download.StatusCode != HttpStatusCode.Found || download.Headers.Location is not { } location)
            return Results.Problem("Couldn't get the Android download link.", statusCode: 502);

        return Results.Ok(new Response(location.ToString()));
    }
}
