using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Users;

public static class ChangeRecoveryCode
{
    // The private key wrapped with a new code the client shows once; the old code stops working. CurrentPassword is the auth key,
    // so a stolen session alone can't plant a code the attacker knows, and the push alert tells the owner if it happens anyway.
    public record Command(string CurrentPassword, string RecoveryWrappedKey, string RecoveryAuth);

    [Authorize]
    [EnableRateLimiting(Login.RateLimit)]
    [WolverinePost("/api/users/me/recovery-code")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Command cmd, ClaimsPrincipal principal, IDocumentSession session)
    {
        var user = await session.LoadAsync<User>(principal.UserId());
        if (user is null) return (Results.Problem("User not found.", statusCode: 401), []);
        if (!Password.Verify(cmd.CurrentPassword ?? "", user.PasswordHash)) return (Results.Problem("Current password is wrong.", statusCode: 400), []);
        if (Keys.NewRecoveryCode(cmd.RecoveryWrappedKey, cmd.RecoveryAuth) is not { } changed) return (Results.Problem("Encryption keys are missing.", statusCode: 400), []);

        user.Apply(changed);
        session.Save(user);
        return (Results.NoContent(), [new SecurityAlert(user.Id, "Your recovery code was changed")]);
    }
}
