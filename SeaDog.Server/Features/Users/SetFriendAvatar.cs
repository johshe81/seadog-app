using System.Security.Claims;
using Amazon.S3;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Users;

public static class SetFriendAvatar
{
    public static string Key(Guid userId, Guid avatarId) => $"friend-avatars/{userId}/{avatarId}";

    [Authorize]
    [WolverinePost("/api/users/me/friends/{friendId}/avatar")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Guid friendId, IFormFile file, ClaimsPrincipal principal, IDocumentSession session, IAmazonS3 storage, Storage options, CancellationToken ct)
    {
        var me = await session.LoadAsync<User>(principal.UserId(), ct);
        if (me is null) return (Results.Problem("User not found.", statusCode: 401), []);
        if (!me.Friends.Contains(friendId)) return (Results.Problem("Not your friend.", statusCode: 404), []);
        if (SetAvatar.Invalid(file) is { } invalid) return (invalid, []);

        var avatarId = Guid.NewGuid();
        await SetAvatar.Upload(file, Key(me.Id, avatarId), storage, options, ct);
        var previous = me.FriendAvatars.GetValueOrDefault(friendId);
        me.Apply(new FriendAvatarSet(friendId, avatarId));
        session.Save(me);
        return (Results.Ok(new { avatarId }), previous == Guid.Empty ? [] : [new StoredFileUnused(Key(me.Id, previous))]);
    }
}
