using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Chats;

public static class GetChat
{
    public const int PageSize = 20;

    // FirstMessageIndex: Messages[0]'s index in the full chat (use it to address likes and as `from` to page).
    // HasOlder: more visible messages precede it; when false, FirstMessageIndex > 0 means earlier messages predate the caller's join.
    // Title: the custom title, if any; FirstText: the first visible text message, which clients show when there is none.
    // Keys: the caller's sealed chat key for every epoch they were in. NeedsNewKey: someone's current public key has no share of
    // the current epoch (they reset their password), so a client should rekey the chat (RekeyChat).
    public record Response(Guid Id, EncryptedText? Title, EncryptedText? FirstText, Guid[] Participants, List<Message> Messages, IReadOnlyList<UserView> Members,
        int FirstMessageIndex, bool HasOlder, int Epoch, Dictionary<int, string> Keys, bool NeedsNewKey);

    [Authorize]
    [WolverineGet("/api/chats/{chatId}")]
    public static async Task<IResult> Handle([ReadAggregate("chatId")] Chat chat, ClaimsPrincipal principal, IQuerySession session, int? from = null)
    {
        var me = principal.UserId();
        if (!chat.Participants.Contains(me)) return Results.Problem("Not a participant.", statusCode: 403);

        var users = await session.LoadManyAsync<User>(chat.Participants);
        var viewer = users.FirstOrDefault(u => u.Id == me);
        var members = users.OrderBy(u => Array.IndexOf(chat.Participants, u.Id)).Select(u => UserView.Of(u, viewer)).ToList();
        var joined = chat.FirstVisibleMessage(me);
        var start = Math.Max(joined, from ?? chat.Messages.Count - PageSize);
        var current = chat.Keys.GetValueOrDefault(chat.Epoch) ?? [];
        var needsNewKey = members.Any(m => m.PublicKey is { } key && current.GetValueOrDefault(m.Id)?.PublicKey != key);

        return Results.Ok(new Response(chat.Id, chat.CustomTitle, chat.FirstText(me),
            chat.Participants, chat.Messages.Skip(start).ToList(), members, start, start > joined, chat.Epoch, chat.SealedKeysFor(me), needsNewKey));
    }
}
