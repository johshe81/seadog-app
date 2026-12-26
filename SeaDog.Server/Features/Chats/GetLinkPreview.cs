using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Chats;

public static partial class GetLinkPreview
{
    public const string Client = "link-preview";
    public const int MaxHtmlBytes = 512 * 1024;
    public const int MaxImageBytes = 1024 * 1024;
    const int MaxTitleLength = 200;
    static readonly string[] ImageTypes = ["image/png", "image/jpeg", "image/gif", "image/webp"];

    // Image is a data: URI, so readers' browsers never contact the linked site.
    public record Response(string? Title, string? Image);

    [Authorize]
    [WolverineGet("/api/link-preview")]
    public static async Task<IResult> Handle(string? url, IHttpClientFactory factory, CancellationToken ct)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https")) return Results.Problem("Not a web link.", statusCode: 400);

        var http = factory.CreateClient(Client);
        var page = await Read(http, uri, "text/html", MaxHtmlBytes, truncate: true, ct);
        if (page is null) return Results.NoContent();

        // ponytail: assumes UTF-8, so titles of pages in legacy encodings may come out garbled.
        var html = Encoding.UTF8.GetString(page.Value.Bytes);
        var meta = MetaTag().Matches(html).Select(m => Attributes(m.Value)).ToList();
        string? Meta(string key) => meta.FirstOrDefault(a => a.GetValueOrDefault("property") == key || a.GetValueOrDefault("name") == key)?.GetValueOrDefault("content") is { Length: > 0 } v ? v : null;

        var title = Clean(Meta("og:title") ?? Meta("twitter:title") ?? TitleTag().Match(html).Groups[1].Value);
        string? image = null;
        if ((Meta("og:image") ?? Meta("twitter:image")) is { } src && Uri.TryCreate(uri, src, out var imageUri) && imageUri.Scheme is "http" or "https"
            && await Read(http, imageUri, "image/", MaxImageBytes, truncate: false, ct) is { } img && ImageTypes.Contains(img.Type))
            image = $"data:{img.Type};base64,{Convert.ToBase64String(img.Bytes)}";

        return title is null && image is null ? Results.NoContent() : Results.Ok(new Response(title, image));
    }

    static async Task<(byte[] Bytes, string Type)?> Read(HttpClient http, Uri uri, string typePrefix, int max, bool truncate, CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct);
            var type = response.Content.Headers.ContentType?.MediaType ?? "";
            if (!response.IsSuccessStatusCode || !type.StartsWith(typePrefix, StringComparison.OrdinalIgnoreCase)) return null;
            if (!truncate && response.Content.Headers.ContentLength > max) return null;

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            var buffer = new byte[max + 1];
            var length = 0;
            int read;
            while (length < buffer.Length && (read = await stream.ReadAsync(buffer.AsMemory(length), ct)) > 0) length += read;
            if (length > max && !truncate) return null;
            return (buffer[..Math.Min(length, max)], type.ToLowerInvariant());
        }
        catch (Exception e) when (e is HttpRequestException or IOException || e is TaskCanceledException && !ct.IsCancellationRequested)
        {
            return null;
        }
    }

    static Dictionary<string, string> Attributes(string tag) => Attribute().Matches(tag)
        .GroupBy(m => m.Groups[1].Value.ToLowerInvariant())
        .ToDictionary(g => g.Key, g => WebUtility.HtmlDecode(g.First().Groups[2].Value.Trim('"', '\'')));

    static string? Clean(string? text)
    {
        var clean = Whitespace().Replace(WebUtility.HtmlDecode(text ?? ""), " ").Trim();
        return clean == "" ? null : clean.Length > MaxTitleLength ? clean[..MaxTitleLength] + "…" : clean;
    }

    [GeneratedRegex(@"<meta\b[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex MetaTag();

    // NonBacktracking: pages are attacker-controlled, and backtracking took minutes on a long run of word characters in one tag.
    [GeneratedRegex(@"([\w:-]+)\s*=\s*(""[^""]*""|'[^']*'|[^\s>]+)", RegexOptions.NonBacktracking)]
    private static partial Regex Attribute();

    [GeneratedRegex(@"<title[^>]*>([^<]*)</title>", RegexOptions.IgnoreCase)]
    private static partial Regex TitleTag();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();

    // Links come from other users, so every connection (redirects included) is checked against the address actually dialed,
    // which keeps the server from being pointed at itself or the private network, even via DNS rebinding.
    public static SocketsHttpHandler Handler() => new()
    {
        UseProxy = false,
        MaxAutomaticRedirections = 5,
        ConnectCallback = async (context, ct) =>
        {
            if (context.DnsEndPoint.Port is not (80 or 443)) throw new HttpRequestException("Only ports 80 and 443 are allowed.");
            var addresses = Candidates(await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, ct));
            if (addresses.Count == 0) throw new HttpRequestException("Not a public address.");
            SocketException? last = null;
            foreach (var address in addresses)
            {
                var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                try
                {
                    await socket.ConnectAsync(address, context.DnsEndPoint.Port, ct);
                    return new NetworkStream(socket, ownsSocket: true);
                }
                catch (SocketException e)
                {
                    socket.Dispose();
                    last = e;
                }
                catch
                {
                    socket.Dispose();
                    throw;
                }
            }
            throw new HttpRequestException("Could not connect.", last);
        },
    };

    // IPv4 first: hosts without outbound IPv6 (e.g. Railway) would otherwise fail on sites that list an AAAA record first.
    public static List<IPAddress> Candidates(IPAddress[] addresses) =>
        addresses.Where(IsPublic).OrderBy(a => a.AddressFamily != AddressFamily.InterNetwork).ToList();

    public static bool IsPublic(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        var b = ip.GetAddressBytes();
        if (ip.AddressFamily == AddressFamily.InterNetwork)
            return !(b[0] is 0 or 10 or 127 or >= 224
                || b[0] == 100 && b[1] is >= 64 and < 128
                || b[0] == 169 && b[1] == 254
                || b[0] == 172 && b[1] is >= 16 and < 32
                || b[0] == 192 && b[1] == 168
                || b[0] == 192 && b[1] == 0 && b[2] == 0
                || b[0] == 198 && b[1] is 18 or 19);
        // Only global unicast (2000::/3), minus 6to4 and Teredo, which tunnel to IPv4 addresses that weren't checked.
        return ip.AddressFamily == AddressFamily.InterNetworkV6 && (b[0] & 0xE0) == 0x20 && !(b[0] == 0x20 && b[1] == 0x02) && !ip.IsIPv6Teredo;
    }
}
