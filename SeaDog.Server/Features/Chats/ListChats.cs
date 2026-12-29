using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Chats;

public static class ListChats
{
    // Enough to list a chat without loading it: Title and FirstText as in GetChat, and Keys holds the caller's sealed key for only
    // the epochs those two are encrypted with. LastMessageAt is null when the caller can see no messages yet.
    public record Response(Guid Id, Guid[] Participants, DateTimeOffset? LastMessageAt, bool Unread, IReadOnlyList<UserView> Members,
        EncryptedText? Title, EncryptedText? FirstText, Dictionary<int, string> Keys);

    // Each chat with only the messages Summarize looks at for one user: the first with text, the last, and the last by someone
    // else. They're picked in Postgres so whole histories aren't loaded and parsed for every list. Only visible ones are left,
    // so nobody has a JoinedAtMessage. Marten reads the id, data and version columns by position.
    static string Trimmed(string chats) => $$"""
        select d.id, d.data || jsonb_build_object('JoinedAtMessage', '{}'::jsonb, 'Messages', (
            with visible as (
                select m.message, m.i from jsonb_array_elements(d.data -> 'Messages') with ordinality as m(message, i)
                where m.i > coalesce((d.data -> 'JoinedAtMessage' ->> me.id)::int, 0))
            select coalesce(jsonb_agg(message order by i), '[]'::jsonb) from visible
            where i in ((select min(i) from visible where message ->> 'Text' <> ''), (select max(i) from visible),
                (select max(i) from visible where message ->> 'SenderId' <> me.id)))), d.mt_version
        from {{chats}} as d, (select ?::text as id) as me
        where d.data -> 'Participants' @> to_jsonb(array[me.id])
        """;

    [Authorize]
    [WolverineGet("/api/chats")]
    public static async Task<IReadOnlyList<Response>> Handle(ClaimsPrincipal principal, IQuerySession session, CancellationToken ct)
    {
        var me = principal.UserId();
        var chats = await session.AdvancedSql.QueryAsync<Chat>(Trimmed(session.DocumentStore.Options.Schema.For<Chat>()), ct, me.ToString());
        var reads = (await session.Query<ChatRead>().Where(r => r.UserId == me).ToListAsync()).ToDictionary(r => r.ChatId, r => r.ReadAt);
        var users = (await session.LoadManyAsync<User>(chats.SelectMany(c => c.Participants).Append(me).Distinct())).ToDictionary(u => u.Id);

        return chats.Select(c => Summarize(c, me, reads.GetValueOrDefault(c.Id, DateTimeOffset.MinValue), users)).ToList();
    }

    public static Response Summarize(Chat chat, Guid me, DateTimeOffset readAt, IReadOnlyDictionary<Guid, User> users)
    {
        var visible = chat.Messages.Skip(chat.FirstVisibleMessage(me)).ToList();
        var unread = visible.Any(m => m.SenderId != me && m.SentAt > readAt);
        var viewer = users.GetValueOrDefault(me);
        var members = chat.Participants.Where(users.ContainsKey).Select(id => UserView.Of(users[id], viewer)).ToList();
        var title = chat.CustomTitle;
        var firstText = chat.FirstText(me);
        var needed = new[] { title?.Epoch, firstText?.Epoch };
        var keys = chat.SealedKeysFor(me).Where(k => needed.Contains(k.Key)).ToDictionary();
        return new Response(chat.Id, chat.Participants, visible.LastOrDefault()?.SentAt, unread, members, title, firstText, keys);
    }
}
