using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class SearchFriends
{
    [Authorize]
    [WolverineGet("/api/users/me/friends")]
    public static async Task<IResult> Handle(string? q, ClaimsPrincipal principal, IQuerySession session)
    {
        var user = await session.LoadAsync<User>(principal.UserId());
        if (user is null) return Results.Problem("User not found.", statusCode: 401);

        var term = (q ?? "").Trim();
        var friends = await session.Query<User>()
            .Where(u => u.Id.IsOneOf(user.Friends)
                && (u.Email.Contains(term, StringComparison.OrdinalIgnoreCase) || u.Name!.Contains(term, StringComparison.OrdinalIgnoreCase)))
            .OrderBy(u => u.Email)
            .ToListAsync();
        return Results.Ok(friends.Select(f => UserView.Of(f, user) with { PublicKey = null }));
    }
}
