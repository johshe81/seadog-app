using System.Reflection;
using System.Text.Json;

namespace SeaDog.Server.Features.Builds;

public static class GetBuildVersion
{
    /// <param name="Version">The build number. Installed apps compare it as a plain number, so it must stay one.</param>
    /// <param name="Breaking">Apps that support less than this must update.</param>
    public record Response(string Version, int Breaking);

    record BreakingVersion(int ServerRequires);

    private static readonly string Version = typeof(GetBuildVersion).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion;
    private static readonly int Breaking = ReadBreaking();

    [WolverineGet("/api/version")]
    public static Response Handle() => new(Version, Breaking);

    private static int ReadBreaking()
    {
        using var json = typeof(GetBuildVersion).Assembly.GetManifestResourceStream("breakingVersion.json")!;
        return JsonSerializer.Deserialize<BreakingVersion>(json, JsonSerializerOptions.Web)!.ServerRequires;
    }
}
