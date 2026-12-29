using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.RateLimiting;
using SeaDog.Server.Common;
using Microsoft.Extensions.Caching.Memory;
using Wolverine;

namespace SeaDog.Server.Features.Users;

public static class RecoverAccount
{
    // WrappedKey is the private key, unwrapped with the recovery code, rewrapped with the new password. A used code is
    // replaced: RecoveryWrappedKey and NewRecoveryAuth come from a new code the client shows once. Code is the authenticator
    // code, needed wherever login would need one (GetRecoveryKey says so), so a leaked recovery code alone can't lock the owner out.
    public record Command(string Email, string RecoveryAuth, string Password, string WrappedKey, string RecoveryWrappedKey, string NewRecoveryAuth, string? Code = null);

    public const string CodeNeeded = "Enter the 6-digit code from your authenticator app.";

    [EnableRateLimiting(Login.RateLimit)]

    [WolverinePost("/api/users/recover")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Command cmd, IDocumentSession session, IMemoryCache failures, TimeProvider time, TwoFactorPolicy policy,
        IDataProtectionProvider protection)
    {
        var user = await session.QueryAsync(new UserByEmail { Email = cmd.Email?.Trim().ToLowerInvariant() ?? "" });
        if (!GetRecoveryKey.RecoveryMatches(user, cmd.RecoveryAuth)) return (Results.Problem(GetRecoveryKey.Wrong, statusCode: 403), []);
        if (user!.Blocked) return (Results.Problem("Your account is blocked.", statusCode: 403), []);
        if (user.NeedsAuthenticatorCode(policy))
        {
            if (string.IsNullOrWhiteSpace(cmd.Code)) return (Results.Problem(CodeNeeded, statusCode: 401), []);
            var secret = TotpSecrets.Reveal(protection, user.TotpSecret!);
            if (Login.UseCode(user, secret, cmd.Code, failures, time) is { } problem) return (problem, []);
            TotpSecrets.Protected(user, secret, protection);
        }
        if (cmd.Password is not { Length: >= 8 }) return (Results.Problem("Password must be at least 8 characters.", statusCode: 400), []);
        if (!Keys.IsValid(cmd.WrappedKey) || Keys.NewRecoveryCode(cmd.RecoveryWrappedKey, cmd.NewRecoveryAuth) is not { } newCode)
            return (Results.Problem("Encryption keys are missing.", statusCode: 400), []);

        user.Apply(new PasswordChanged(Password.Hash(cmd.Password), cmd.WrappedKey));
        user.Apply(newCode);
        session.Save(user);
        OutgoingMessages outgoing = [new SecurityAlert(user.Id, "Your password was reset with your recovery code")];
        outgoing.Schedule(new SignedOutEverywhere(user.Id), time.GetUtcNow() + SignedOutEverywhere.AfterAlert);
        return (Results.NoContent(), outgoing);
    }
}
