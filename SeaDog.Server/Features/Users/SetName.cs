using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class SetName
{
    public record Command(string? Name);

    [Authorize]
    [WolverinePost("/api/users/me/name")]
    public static async Task<IResult> Handle(Command cmd, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (await session.LoadAsync<User>(principal.UserId()) is not { } user) return Results.Problem("User not found.", statusCode: 401);

        var name = cmd.Name?.Trim();
        if (name?.Length > 100) return Results.Problem("Name must be at most 100 characters.", statusCode: 400);

        user.Apply(new NameSet(string.IsNullOrEmpty(name) ? null : name));
        session.Save(user);
        return Results.NoContent();
    }
}
