using Microsoft.AspNetCore.RateLimiting;
using System.Buffers.Text;
using System.Net.Mail;
using System.Security.Cryptography;
using Wolverine;

namespace SeaDog.Server.Features.Users;

public static class RequestInvite
{
    public record Command(string Email);

    // Known emails get the same answer as new ones so the form can't be used to probe who is registered.
    [EnableRateLimiting(Login.RateLimit)]
    [WolverinePost("/api/invites")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Command cmd, IDocumentSession session, TimeProvider time)
    {
        var email = cmd.Email?.Trim().ToLowerInvariant() ?? "";
        if (!MailAddress.TryCreate(email, out _) || email.Length > 254) return (Results.Problem("Invalid email.", statusCode: 400), []);
        if (await session.QueryAsync(new OpenInviteByEmail { Email = email }) is not null
            || await session.QueryAsync(new UserByEmail { Email = email }) is not null)
            return (Results.NoContent(), []);

        session.Store(new Invite { Id = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(24)), Email = email, RequestedAt = time.GetUtcNow() });
        return (Results.NoContent(), [new InviteRequested(email)]);
    }
}
