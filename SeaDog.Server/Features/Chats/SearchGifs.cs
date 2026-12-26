using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Chats;

public record KlipySettings(string ApiKey);

public static class SearchGifs
{
    public const string KlipyClient = "klipy";
    public const int MaxResults = 24;

    // Url is a medium animated GIF to send; PreviewUrl a small one for the picker grid. Width/Height are Url's.
    public record Result(string Url, string PreviewUrl, int Width, int Height, string Title);
    public record Response(IReadOnlyList<Result> Results);

    record KlipyResponse(bool Result, KlipyPage? Data);
    record KlipyPage(KlipyItem[]? Data);
    record KlipyItem(string? Type, string? Title, Dictionary<string, Dictionary<string, KlipyFile>>? File);
    record KlipyFile(string? Url, int Width, int Height);

    // Proxied so the key stays secret and users' IPs never reach Klipy; customer_id is a stable hash, never the user id itself.
    [Authorize]
    [WolverineGet("/api/gifs")]
    public static async Task<IResult> Handle(string? q, ClaimsPrincipal principal, KlipySettings klipy, IHttpClientFactory factory, CancellationToken ct)
    {
        if (klipy.ApiKey == "") return Results.Problem("GIF search isn't set up.", statusCode: 503);

        var query = q?.Trim() ?? "";
        var customer = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"seadog-klipy:{principal.UserId()}")))[..32];
        var path = $"api/v1/{Uri.EscapeDataString(klipy.ApiKey)}/gifs/{(query == "" ? "trending" : "search")}?per_page={MaxResults}&customer_id={customer}&content_filter=high&format_filter=gif,webp"
            + (query == "" ? "" : $"&q={Uri.EscapeDataString(query)}");

        KlipyResponse? body;
        try
        {
            using var response = await factory.CreateClient(KlipyClient).GetAsync(path, ct);
            if (!response.IsSuccessStatusCode) return Failed();
            body = await response.Content.ReadFromJsonAsync<KlipyResponse>(ct);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || e is TaskCanceledException && !ct.IsCancellationRequested)
        {
            return Failed();
        }
        if (body is not { Result: true, Data.Data: { } items }) return Failed();

        var results = items
            .Where(i => i.Type == "gif")
            .Select(i => (Item: i, Gif: Format(i, "md", "gif"), Preview: Format(i, "sm", "webp") ?? Format(i, "sm", "gif")))
            .Where(x => x.Gif is { Width: > 0, Height: > 0 } && Gif.IsKlipyMedia(x.Gif.Url) && Gif.IsKlipyMedia(x.Preview?.Url))
            .Take(MaxResults)
            .Select(x => new Result(x.Gif!.Url!, x.Preview!.Url!, x.Gif.Width, x.Gif.Height, x.Item.Title ?? ""))
            .ToList();
        return Results.Ok(new Response(results));
    }

    static KlipyFile? Format(KlipyItem item, string size, string format) => item.File?.GetValueOrDefault(size)?.GetValueOrDefault(format);

    static IResult Failed() => Results.Problem("GIF search failed.", statusCode: 502);
}
