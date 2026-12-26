using Microsoft.AspNetCore.RateLimiting;
using System.Net.Mail;
using SeaDog.Server.Common;

namespace SeaDog.Server.Features.Users;

public static class RegisterUser
{
    public record Command(string Token, string Email, string Password, string Name, Keys Keys);

    // Token is an approved invite's id, or the admin setup token, which can be used once (its use is stored as a used invite).
    // Invitees type their email too, since the client derives their keys from it (see Keys).
    [EnableRateLimiting(Login.RateLimit)]
    [WolverinePost("/api/users")]
    public static async Task<IResult> Handle(Command cmd, IDocumentSession session, AdminSetup setup, TimeProvider time)
    {
        var token = cmd.Token ?? "";
        var invite = token == "" ? null : await session.LoadAsync<Invite>(token);
        var admin = setup.Matches(token);
        if (admin ? invite is not null : invite?.Status != InviteStatus.Approved)
            return Results.Problem("This invite link is invalid or has already been used.", statusCode: 403);

        var email = cmd.Email?.Trim().ToLowerInvariant() ?? "";
        if (!MailAddress.TryCreate(email, out _)) return Results.Problem("Invalid email.", statusCode: 400);
        if (!admin && email != invite!.Email) return Results.Problem("Use the email address your invite was sent to.", statusCode: 400);
        var name = cmd.Name?.Trim() ?? "";
        if (name.Length == 0) return Results.Problem("Name is required.", statusCode: 400);
        if (name.Length > 100) return Results.Problem("Name must be at most 100 characters.", statusCode: 400);
        if (cmd.Password is not { Length: >= 8 }) return Results.Problem("Password must be at least 8 characters.", statusCode: 400);
        if (!Keys.AreValid(cmd.Keys)) return Results.Problem("Encryption keys are missing.", statusCode: 400);
        if (await session.QueryAsync(new UserByEmail { Email = email }) is not null) return Results.Problem("Email already registered.", statusCode: 409);

        invite ??= new Invite { Id = token, Email = email, RequestedAt = time.GetUtcNow() };
        invite.Status = InviteStatus.Used;
        session.Store(invite);

        var user = User.Create(new UserRegistered(Guid.CreateVersion7(), email, Password.Hash(cmd.Password)));
        user.Apply(new NameSet(name));
        user.Apply(cmd.Keys.ToEvent());
        if (admin) user.Apply(new AdminGranted());
        if (invite.TwoFactorOff) user.Apply(new TwoFactorTurnedOff());
        session.Insert(user);
        return Results.Created($"/api/users/{user.Id}", UserView.Of(user));
    }
}
