using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using SeaDog.Server.Features.Users;
using Wolverine.Http;

namespace SeaDog.Server.Tests.Features.Users;

public class RateLimitTests
{
    static readonly MethodInfo[] Endpoints = typeof(Login).Assembly.GetTypes()
        .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Static))
        .Where(m => m.GetCustomAttribute<WolverineHttpMethodAttribute>() is not null)
        .ToArray();

    static bool Limited(MethodInfo m) => m.GetCustomAttribute<EnableRateLimitingAttribute>()?.PolicyName == Login.RateLimit;

    // Only these anonymous endpoints check nothing secret; every other one checks a password, code or token.
    static readonly string[] Unchecked = ["Logout", "GetPushKey", "GetBuildVersion"];

    [Fact]
    public void Every_anonymous_endpoint_that_checks_a_secret_is_rate_limited()
    {
        var anonymous = Endpoints.Where(m => m.GetCustomAttribute<AuthorizeAttribute>() is null && !Unchecked.Contains(m.DeclaringType!.Name)).ToList();

        Assert.NotEmpty(anonymous);
        Assert.All(anonymous, m => Assert.True(Limited(m), $"{m.DeclaringType!.Name} is not rate limited"));
    }

    [Theory]
    [InlineData(typeof(ChangePassword))]
    [InlineData(typeof(ChangeRecoveryCode))]
    public void Signed_in_password_checks_are_rate_limited_too(Type slice) => Assert.True(Limited(slice.GetMethod("Handle")!));
}
