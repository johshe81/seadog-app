using SeaDog.Server.Features.Builds;

namespace SeaDog.Server.Tests.Features.Builds;

public class GetBuildVersionTests
{
    [Fact]
    public void Returns_the_informational_version() => Assert.StartsWith("dev", GetBuildVersion.Handle().Version);

    [Fact]
    public void Returns_the_breaking_version_from_the_shared_file() => Assert.True(GetBuildVersion.Handle().Breaking >= 1);
}
