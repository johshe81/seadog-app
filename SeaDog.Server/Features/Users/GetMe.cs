using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class GetMe
{
    // PendingInvites is only counted for admins (0 otherwise).
    public record Response(Guid Id, string Email, string? Name, string Role, int PendingInvites, Guid? AvatarId, IReadOnlyList<UserView> Friends, string? PublicKey, string? WrappedKey);

    [Authorize]
    [WolverineGet("/api/users/me")]
    public static async Task<IResult> Handle(ClaimsPrincipal principal, IQuerySession session)
    {
        var user = await session.LoadAsync<User>(principal.UserId());
        if (user is null) return Results.Problem("User not found.", statusCode: 401);

        var friends = await session.LoadManyAsync<User>(user.Friends);
        var pending = user.IsAdmin ? await session.Query<Invite>().CountAsync(i => i.Status == InviteStatus.Pending) : 0;
        return Results.Ok(new Response(user.Id, user.Email, user.Name, user.Role, pending, user.AvatarId, friends.Select(f => UserView.Of(f, user)).OrderBy(f => f.Email).ToList(), user.PublicKey, user.WrappedKey));
    }
}
