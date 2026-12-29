using System.Buffers.Text;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class ResetPassword
{
    // Token goes in a one-time /reset-password/{token} link the admin sends; issuing a new one voids the previous link.
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    public record Response(string Token);

    [Authorize(Roles = Roles.Admin)]
    [WolverinePost("/api/users/{userId}/reset-password")]
    public static IResult Handle([Entity("userId")] User user, IDocumentSession session, TimeProvider time)
    {
        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(24));
        user.Apply(new PasswordResetIssued(Keys.HashRecovery(token), time.GetUtcNow() + Lifetime));
        session.Save(user);
        return Results.Ok(new Response(token));
    }
}
