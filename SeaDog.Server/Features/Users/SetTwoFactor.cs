using Microsoft.AspNetCore.Authorization;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class SetTwoFactor
{
    // Off lets the user log in with only a password (e.g. test users); turning it back on makes them set up a new authenticator.
    public record Command(bool On);

    [Authorize(Roles = Roles.Admin)]
    [WolverinePost("/api/users/{userId}/two-factor")]
    public static IResult Handle(Command cmd, [Entity("userId")] User user, IDocumentSession session)
    {
        if (cmd.On == !user.TwoFactorOff) return Results.NoContent();

        if (cmd.On) user.Apply(new TwoFactorTurnedOn());
        else user.Apply(new TwoFactorTurnedOff());
        session.Save(user);
        return Results.NoContent();
    }
}
