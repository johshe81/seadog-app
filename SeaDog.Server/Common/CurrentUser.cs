using System.Security.Claims;

namespace SeaDog.Server.Common;

public static class CurrentUser
{
    public static Guid UserId(this ClaimsPrincipal principal) => Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
