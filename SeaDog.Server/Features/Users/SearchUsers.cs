using System.Linq.Expressions;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class SearchUsers
{
    public const int Limit = 20;

    public record Response(Guid Id, string Email, string? Name, bool Blocked, bool TwoFactorOff, Guid? AvatarId)
    {
        public static Response Of(User u, bool admin) => new(u.Id, u.Email, u.Name, u.Blocked, admin && u.TwoFactorOff, u.AvatarId);
    }

    // Only admins see blocked users, so they can unblock them, and whether 2FA is off.
    [Authorize]
    [WolverineGet("/api/users")]
    public static async Task<IReadOnlyList<Response>> Handle(string? q, ClaimsPrincipal principal, IQuerySession session)
    {
        var admin = principal.IsInRole(Roles.Admin);
        var users = await session.Query<User>().Where(Matches(q, admin)).OrderBy(u => u.Email).Take(Limit).ToListAsync();
        return [.. users.Select(u => Response.Of(u, admin))];
    }

    public static Expression<Func<User, bool>> Matches(string? q, bool admin)
    {
        var term = (q ?? "").Trim();
        return u => (u.Email.Contains(term, StringComparison.OrdinalIgnoreCase) || (u.Name != null && u.Name.Contains(term, StringComparison.OrdinalIgnoreCase)))
            && (admin || !u.Blocked);
    }
}
