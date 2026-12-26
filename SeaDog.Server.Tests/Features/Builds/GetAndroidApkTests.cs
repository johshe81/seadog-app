using System.Net;
using SeaDog.Server.Features.Builds;

namespace SeaDog.Server.Tests.Features.Builds;

public class GetAndroidApkTests
{
    const string SignedUrl = "https://release-assets.githubusercontent.com/signed/seadog.apk";

    class FakeGitHub(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request);
            return Task.FromResult(respond(request));
        }
    }

    static (IHttpClientFactory Factory, FakeGitHub GitHub) GitHub(Func<HttpRequestMessage, HttpResponseMessage> respond)
    {
        var github = new FakeGitHub(respond);
        var factory = Substitute.For<IHttpClientFactory>();
        factory.CreateClient(GetAndroidApk.GitHubClient).Returns(new HttpClient(github) { BaseAddress = new Uri("https://api.github.com/repos/o/r/") });
        return (factory, github);
    }

    static HttpResponseMessage Json(string json) => new(HttpStatusCode.OK) { Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json") };

    static HttpResponseMessage Redirect(string url) => new(HttpStatusCode.Found) { Headers = { Location = new Uri(url) } };

    const string ReleaseJson = """{ "assets": [{ "id": 7, "name": "notes.txt" }, { "id": 9, "name": "app-debug.apk" }] }""";

    [Fact]
    public async Task Returns_the_signed_download_link_of_the_apk_asset()
    {
        var (factory, github) = GitHub(r => r.RequestUri!.AbsolutePath.EndsWith("/releases/tags/android") ? Json(ReleaseJson) : Redirect(SignedUrl));

        var result = await GetAndroidApk.Handle(factory, default);

        Assert.Equal(SignedUrl, result.Value<GetAndroidApk.Response>().Url);
        var download = github.Requests[1];
        Assert.Equal("/repos/o/r/releases/assets/9", download.RequestUri!.AbsolutePath);
        Assert.Contains(download.Headers.Accept, h => h.MediaType == "application/octet-stream");
    }

    [Fact]
    public async Task Missing_release_is_404()
    {
        var (factory, _) = GitHub(_ => new HttpResponseMessage(HttpStatusCode.NotFound));

        var result = await GetAndroidApk.Handle(factory, default);

        Assert.Equal(404, result.Status());
    }

    [Fact]
    public async Task Release_without_an_apk_is_404()
    {
        var (factory, _) = GitHub(_ => Json("""{ "assets": [{ "id": 7, "name": "notes.txt" }] }"""));

        var result = await GetAndroidApk.Handle(factory, default);

        Assert.Equal(404, result.Status());
    }

    [Fact]
    public async Task Download_without_a_redirect_is_502()
    {
        var (factory, _) = GitHub(r => r.RequestUri!.AbsolutePath.EndsWith("/releases/tags/android") ? Json(ReleaseJson) : new HttpResponseMessage(HttpStatusCode.Unauthorized));

        var result = await GetAndroidApk.Handle(factory, default);

        Assert.Equal(502, result.Status());
    }
}
