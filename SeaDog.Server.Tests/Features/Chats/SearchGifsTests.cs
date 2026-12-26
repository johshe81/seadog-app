using System.Net;
using System.Web;
using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class SearchGifsTests
{
    readonly Guid me = Guid.NewGuid();

    class FakeKlipy(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request);
            return Task.FromResult(respond(request));
        }
    }

    static HttpResponseMessage Json(string json) => new(HttpStatusCode.OK) { Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json") };

    static string Item(string type, string md, string sm, string? title = "Hello") => $$"""
        { "id": 1, "type": "{{type}}", "title": {{(title is null ? "null" : $"\"{title}\"")}}, "file": {
            "md": { "gif": { "url": "{{md}}", "width": 498, "height": 280, "size": 1 } },
            "sm": { "gif": { "url": "{{sm}}.gif", "width": 220, "height": 124 }, "webp": { "url": "{{sm}}.webp", "width": 220, "height": 124 } } } }
        """;

    static string Page(params string[] items) => $$"""{ "result": true, "data": { "data": [{{string.Join(",", items)}}], "current_page": 1, "per_page": 24, "has_next": true } }""";

    async Task<(IResult Result, FakeKlipy Klipy)> Search(string? q, Func<HttpRequestMessage, HttpResponseMessage> respond, string key = "k/ey")
    {
        var klipy = new FakeKlipy(respond);
        var factory = Substitute.For<IHttpClientFactory>();
        factory.CreateClient(SearchGifs.KlipyClient).Returns(new HttpClient(klipy) { BaseAddress = new Uri("https://api.klipy.com/") });
        return (await SearchGifs.Handle(q, Fakes.Principal(me), new KlipySettings(key), factory, default), klipy);
    }

    [Fact]
    public async Task Searches_and_maps_md_gifs_with_small_previews()
    {
        var (result, klipy) = await Search(" cats & dogs ", _ => Json(Page(Item("gif", "https://static.klipy.com/md.gif", "https://static1.klipy.com/sm"))));

        var gif = Assert.Single(result.Value<SearchGifs.Response>().Results);
        Assert.Equal(new SearchGifs.Result("https://static.klipy.com/md.gif", "https://static1.klipy.com/sm.webp", 498, 280, "Hello"), gif);
        var request = Assert.Single(klipy.Requests).RequestUri!;
        Assert.Equal("/api/v1/k%2Fey/gifs/search", request.AbsolutePath);
        var query = HttpUtility.ParseQueryString(request.Query);
        Assert.Equal("cats & dogs", query["q"]);
        Assert.Equal("24", query["per_page"]);
        Assert.Equal("high", query["content_filter"]);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public async Task Empty_query_returns_trending(string? q)
    {
        var (_, klipy) = await Search(q, _ => Json(Page()));

        var request = Assert.Single(klipy.Requests).RequestUri!;
        Assert.EndsWith("/gifs/trending", request.AbsolutePath);
        Assert.Null(HttpUtility.ParseQueryString(request.Query)["q"]);
    }

    [Fact]
    public async Task Sends_a_stable_hashed_customer_id_instead_of_the_user_id()
    {
        var (_, first) = await Search("a", _ => Json(Page()));
        var (_, second) = await Search("b", _ => Json(Page()));

        var uri = first.Requests[0].RequestUri!;
        var customer = HttpUtility.ParseQueryString(uri.Query)["customer_id"];
        Assert.False(string.IsNullOrEmpty(customer));
        Assert.Equal(customer, HttpUtility.ParseQueryString(second.Requests[0].RequestUri!.Query)["customer_id"]);
        Assert.DoesNotContain(me.ToString("N"), uri.ToString().Replace("-", ""), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Skips_ads_and_media_outside_klipys_cdn_and_defaults_missing_titles()
    {
        var (result, _) = await Search("a", _ => Json(Page(
            Item("ad", "https://static.klipy.com/ad.gif", "https://static.klipy.com/ad"),
            Item("gif", "https://evil.com/x.gif", "https://static.klipy.com/x"),
            Item("gif", "https://static.klipy.com/ok.gif", "https://static.klipy.com/ok", title: null))));

        var gif = Assert.Single(result.Value<SearchGifs.Response>().Results);
        Assert.Equal("https://static.klipy.com/ok.gif", gif.Url);
        Assert.Equal("", gif.Title);
    }

    [Fact]
    public async Task Caps_results()
    {
        var items = Enumerable.Range(0, 30).Select(i => Item("gif", $"https://static.klipy.com/{i}.gif", $"https://static.klipy.com/{i}")).ToArray();

        var (result, _) = await Search("a", _ => Json(Page(items)));

        Assert.Equal(SearchGifs.MaxResults, result.Value<SearchGifs.Response>().Results.Count);
    }

    [Fact]
    public async Task Missing_key_is_503()
    {
        var (result, klipy) = await Search("a", _ => Json(Page()), key: "");

        Assert.Equal(503, result.Status());
        Assert.Equal("GIF search isn't set up.", result.Detail());
        Assert.Empty(klipy.Requests);
    }

    public static TheoryData<Func<HttpRequestMessage, HttpResponseMessage>> Failures => new()
    {
        _ => new HttpResponseMessage(HttpStatusCode.Unauthorized),
        _ => Json("""{ "result": false }"""),
        _ => Json("not json"),
        _ => throw new HttpRequestException("down"),
        _ => throw new TaskCanceledException("timeout"),
    };

    [Theory]
    [MemberData(nameof(Failures))]
    public async Task Klipy_failures_are_502(Func<HttpRequestMessage, HttpResponseMessage> respond)
    {
        var (result, _) = await Search("a", respond);

        Assert.Equal(502, result.Status());
        Assert.Equal("GIF search failed.", result.Detail());
    }
}
