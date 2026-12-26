using System.Net;
using Microsoft.AspNetCore.Http.HttpResults;
using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class GetLinkPreviewTests
{
    class FakeWeb(Dictionary<string, HttpResponseMessage> pages) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(pages.GetValueOrDefault(request.RequestUri!.ToString()) ?? new HttpResponseMessage(HttpStatusCode.NotFound));
    }

    static HttpResponseMessage Html(string html) => new(HttpStatusCode.OK) { Content = new StringContent(html, System.Text.Encoding.UTF8, "text/html") };

    static HttpResponseMessage Image(string type, int size = 3) =>
        new(HttpStatusCode.OK) { Content = new ByteArrayContent(new byte[size]) { Headers = { ContentType = new(type) } } };

    static Task<IResult> Preview(string? url, Dictionary<string, HttpResponseMessage> pages)
    {
        var factory = Substitute.For<IHttpClientFactory>();
        factory.CreateClient(GetLinkPreview.Client).Returns(new HttpClient(new FakeWeb(pages)));
        return GetLinkPreview.Handle(url, factory, default);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("not a url")]
    [InlineData("ftp://sea.dog/x")]
    [InlineData("file:///etc/passwd")]
    public async Task Rejects_anything_but_web_links(string? url)
    {
        var result = await Preview(url, []);

        Assert.Equal(400, Assert.IsType<ProblemHttpResult>(result).StatusCode);
    }

    [Fact]
    public async Task Reads_open_graph_title_and_inlines_the_image_resolved_against_the_page()
    {
        var result = await Preview("https://sea.dog/post", new()
        {
            ["https://sea.dog/post"] = Html("""<head><title>Ignored</title><meta content="/img/a.png" property='og:image'><meta property="og:title" content="Fish &amp; chips"></head>"""),
            ["https://sea.dog/img/a.png"] = Image("image/png"),
        });

        Assert.Equal(new GetLinkPreview.Response("Fish & chips", "data:image/png;base64,AAAA"), result.Value<GetLinkPreview.Response>());
    }

    [Fact]
    public async Task Falls_back_to_twitter_tags_then_the_title_tag()
    {
        var twitter = await Preview("https://a.b/", new() { ["https://a.b/"] = Html("""<title>Page</title><meta name="twitter:title" content="Tweet">""") });
        var titleTag = await Preview("https://a.b/", new() { ["https://a.b/"] = Html("<title>\n  A   page\n</title>") });

        Assert.Equal("Tweet", twitter.Value<GetLinkPreview.Response>().Title);
        Assert.Equal(new GetLinkPreview.Response("A page", null), titleTag.Value<GetLinkPreview.Response>());
    }

    [Fact]
    public async Task Truncates_long_titles()
    {
        var result = await Preview("https://a.b/", new() { ["https://a.b/"] = Html($"<title>{new string('x', 300)}</title>") });

        Assert.Equal(201, result.Value<GetLinkPreview.Response>().Title!.Length);
    }

    [Theory]
    [InlineData("image/svg+xml", 3)]
    [InlineData("text/html", 3)]
    [InlineData("image/png", GetLinkPreview.MaxImageBytes + 1)]
    public async Task Drops_images_that_are_not_small_raster_images(string type, int size)
    {
        var result = await Preview("https://a.b/", new()
        {
            ["https://a.b/"] = Html("""<title>T</title><meta property="og:image" content="https://a.b/i">"""),
            ["https://a.b/i"] = Image(type, size),
        });

        Assert.Equal(new GetLinkPreview.Response("T", null), result.Value<GetLinkPreview.Response>());
    }

    [Fact]
    public async Task Drops_images_on_other_schemes()
    {
        var result = await Preview("https://a.b/", new() { ["https://a.b/"] = Html("""<title>T</title><meta property="og:image" content="file:///etc/passwd">""") });

        Assert.Null(result.Value<GetLinkPreview.Response>().Image);
    }

    [Fact]
    public async Task Parses_a_hostile_page_in_linear_time()
    {
        var page = Html($"<title>T</title><meta {new string('a', GetLinkPreview.MaxHtmlBytes - 100)}>");

        var result = await Task.Run(() => Preview("https://a.b/", new() { ["https://a.b/"] = page })).WaitAsync(TimeSpan.FromSeconds(10));

        Assert.Equal("T", result.Value<GetLinkPreview.Response>().Title);
    }

    [Fact]
    public async Task Returns_no_content_for_failed_non_html_or_empty_pages()
    {
        Assert.IsType<NoContent>(await Preview("https://a.b/", []));
        Assert.IsType<NoContent>(await Preview("https://a.b/", new() { ["https://a.b/"] = Image("image/png") }));
        Assert.IsType<NoContent>(await Preview("https://a.b/", new() { ["https://a.b/"] = Html("<p>no meta</p>") }));
    }

    [Fact]
    public void Tries_public_ipv4_addresses_before_ipv6()
    {
        var resolved = new[] { "2a02:26f0::1", "10.0.0.1", "80.239.138.105", "::1", "80.239.138.96" }.Select(IPAddress.Parse).ToArray();

        Assert.Equal(["80.239.138.105", "80.239.138.96", "2a02:26f0::1"], GetLinkPreview.Candidates(resolved).Select(a => a.ToString()));
    }

    [Theory]
    [InlineData("8.8.8.8", true)]
    [InlineData("2606:4700:4700::1111", true)]
    [InlineData("127.0.0.1", false)]
    [InlineData("10.1.2.3", false)]
    [InlineData("172.16.0.1", false)]
    [InlineData("192.168.1.1", false)]
    [InlineData("169.254.169.254", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("0.0.0.0", false)]
    [InlineData("224.0.0.1", false)]
    [InlineData("::1", false)]
    [InlineData("::ffff:127.0.0.1", false)]
    [InlineData("fd12::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("2002:7f00:1::", false)]
    [InlineData("2001:0:7f00:1::", false)]
    public void Only_connects_to_public_addresses(string address, bool allowed)
    {
        Assert.Equal(allowed, GetLinkPreview.IsPublic(IPAddress.Parse(address)));
    }
}
