using Microsoft.AspNetCore.Authorization;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class ResetTwoFactor
{
    // The user sets up a new authenticator at their next login.
    [Authorize(Roles = Roles.Admin)]
    [WolverinePost("/api/users/{userId}/reset-2fa")]
    public static IResult Handle([Entity("userId")] User user, IDocumentSession session)
    {
        if (user.TotpSecret is null) return Results.NoContent();

        user.Apply(new TotpReset());
        session.Save(user);
        return Results.NoContent();
    }
}
