using Microsoft.AspNetCore.Authentication.Cookies;

namespace SeaDog.Server.Features.Users;

public static class Logout
{
    [WolverinePost("/api/users/logout")]
    public static IResult Handle(HttpResponse response)
    {
        response.Cookies.Delete(Login.DeviceCookie, Login.DeviceCookieOptions());
        return Results.SignOut(authenticationSchemes: [CookieAuthenticationDefaults.AuthenticationScheme]);
    }
}
