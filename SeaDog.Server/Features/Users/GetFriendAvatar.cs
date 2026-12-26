using System.Security.Claims;
using Amazon.S3;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class GetFriendAvatar
{
    [Authorize]
    [WolverineGet("/api/users/me/friends/{friendId}/avatars/{avatarId}")]
    public static async Task<IResult> Handle(Guid friendId, Guid avatarId, ClaimsPrincipal principal, IQuerySession session, IAmazonS3 storage, Storage options, HttpResponse response, CancellationToken ct)
    {
        var me = await session.LoadAsync<User>(principal.UserId(), ct);
        if (me is null || me.FriendAvatars.GetValueOrDefault(friendId) != avatarId) return Results.NotFound();
        return await GetAvatar.Serve(SetFriendAvatar.Key(me.Id, avatarId), storage, options, response, ct);
    }
}
