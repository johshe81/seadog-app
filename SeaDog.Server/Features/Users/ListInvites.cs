using System.Linq.Expressions;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class ListInvites
{
    public record Response(string Id, string Email, DateTimeOffset RequestedAt, bool Approved, bool TwoFactorOff)
    {
        public static Response Of(Invite i) => new(i.Id, i.Email, i.RequestedAt, i.Status == InviteStatus.Approved, i.TwoFactorOff);
    }

    public static readonly Expression<Func<Invite, bool>> Open = i => i.Status != InviteStatus.Used;

    [Authorize(Roles = Roles.Admin)]
    [WolverineGet("/api/invites")]
    public static async Task<IReadOnlyList<Response>> Handle(IQuerySession session) =>
        [.. (await session.Query<Invite>().Where(Open).OrderBy(i => i.RequestedAt).ToListAsync()).Select(Response.Of)];
}
