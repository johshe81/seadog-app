using Microsoft.AspNetCore.RateLimiting;
using SeaDog.Server.Common;
using Wolverine;

namespace SeaDog.Server.Features.Users;

public static class ChooseNewPassword
{
    // A reset can't recover the old private key, so the client sends a whole new set and older messages stay unreadable.
    // Email is checked because the client derives the keys from it.
    public record Command(string Token, string Email, string Password, Keys Keys);

    [EnableRateLimiting(Login.RateLimit)]
    [WolverinePost("/api/password-resets")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Command cmd, IDocumentSession session, TimeProvider time)
    {
        var token = cmd.Token ?? "";
        var user = token == "" ? null : await session.QueryAsync(new UserByResetToken { Token = Keys.HashRecovery(token) });
        if (user is null || !(user.PasswordResetExpiresAt > time.GetUtcNow())) return (Results.Problem("This reset link is invalid, expired or already used. Ask an admin for a new one.", statusCode: 403), []);
        if (user.Email != cmd.Email?.Trim().ToLowerInvariant()) return (Results.Problem("That isn't this account's email address.", statusCode: 400), []);
        if (cmd.Password is not { Length: >= 8 }) return (Results.Problem("Password must be at least 8 characters.", statusCode: 400), []);
        if (!Keys.AreValid(cmd.Keys)) return (Results.Problem("Encryption keys are missing.", statusCode: 400), []);

        user.Apply(new PasswordChanged(Password.Hash(cmd.Password), cmd.Keys.WrappedKey));
        user.Apply(cmd.Keys.ToEvent());
        session.Save(user);
        OutgoingMessages outgoing = [new SecurityAlert(user.Id, "Your password was reset with a link from an admin")];
        outgoing.Schedule(new SignedOutEverywhere(user.Id), time.GetUtcNow() + SignedOutEverywhere.AfterAlert);
        return (Results.NoContent(), outgoing);
    }
}
