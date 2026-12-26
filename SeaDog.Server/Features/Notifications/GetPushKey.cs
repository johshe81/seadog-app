using Lib.AspNetCore.WebPush;
using Microsoft.Extensions.Options;

namespace SeaDog.Server.Features.Notifications;

public static class GetPushKey
{
    public record Response(string PublicKey);

    [WolverineGet("/api/push/key")]
    public static Response Handle(IOptions<PushServiceClientOptions> options) => new(options.Value.PublicKey);
}
