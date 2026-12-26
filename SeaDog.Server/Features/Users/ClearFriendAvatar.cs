using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Users;

public static class ClearFriendAvatar
{
    [Authorize]
    [WolverineDelete("/api/users/me/friends/{friendId}/avatar")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Guid friendId, ClaimsPrincipal principal, IDocumentSession session, CancellationToken ct)
    {
        var me = await session.LoadAsync<User>(principal.UserId(), ct);
        if (me is null) return (Results.Problem("User not found.", statusCode: 401), []);

        if (!me.FriendAvatars.TryGetValue(friendId, out var photo)) return (Results.NoContent(), []);

        me.Apply(new FriendAvatarCleared(friendId));
        session.Save(me);
        return (Results.NoContent(), [new StoredFileUnused(SetFriendAvatar.Key(me.Id, photo))]);
    }
}
