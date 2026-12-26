using Microsoft.AspNetCore.RateLimiting;

namespace SeaDog.Server.Features.Users;

public static class GetRecoveryKey
{
    public record Command(string Email, string RecoveryAuth);
    // NeedsCode: RecoverAccount will ask for an authenticator code, so the client can ask for it before sending the rest.
    public record Response(string RecoveryWrappedKey, bool NeedsCode);

    public const string Wrong = "Wrong email or recovery code.";

    // POST because the body carries a secret. Codes have 180 random bits, so guessing needs no rate limit.
    [EnableRateLimiting(Login.RateLimit)]
    [WolverinePost("/api/users/recovery-key")]
    public static async Task<IResult> Handle(Command cmd, IQuerySession session, TwoFactorPolicy policy)
    {
        var user = await session.QueryAsync(new UserByEmail { Email = cmd.Email?.Trim().ToLowerInvariant() ?? "" });
        if (!RecoveryMatches(user, cmd.RecoveryAuth)) return Results.Problem(Wrong, statusCode: 403);
        return Results.Ok(new Response(user!.RecoveryWrappedKey!, user.NeedsAuthenticatorCode(policy)));
    }

    public static bool RecoveryMatches(User? user, string? recoveryAuth) =>
        user is { RecoveryWrappedKey: not null } && Keys.RecoveryMatches(recoveryAuth, user.RecoveryHash);
}
