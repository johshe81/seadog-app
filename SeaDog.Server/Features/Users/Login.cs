using System.Runtime.CompilerServices;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Caching.Memory;

namespace SeaDog.Server.Features.Users;

public static class Login
{
    // Password is the auth key the client derives from the typed password (see Keys).
    public record Command(string Email, string Password, bool RememberMe = false, string? Code = null, string? Secret = null);

    // Unless 2FA is off (for everyone or for this user), a correct password alone doesn't sign in. Step "code" asks for the authenticator code; "setup" (no 2FA yet)
    // hands out a new secret, which the client sends back as Secret with a code from it to turn 2FA on.
    public record Response(string Step, string? Secret = null, string? Uri = null);

    public const int MaxCodeFailures = 5;

    /// <summary>The rate-limit policy (per client address, see Program.cs) on every endpoint that checks a password, code or token anonymously.</summary>
    public const string RateLimit = "auth";

    // ponytail: failures are counted in this server's memory; move the counter to the database if it runs on several instances.
    [EnableRateLimiting(RateLimit)]
    [WolverinePost("/api/users/login")]
    public static async Task<IResult> Handle(Command cmd, IDocumentSession session, IMemoryCache failures, TimeProvider time, TwoFactorPolicy policy,
        HttpContext context, IDataProtectionProvider protection)
    {
        var email = cmd.Email?.Trim().ToLowerInvariant() ?? "";
        var user = await session.QueryAsync(new UserByEmail { Email = email });
        var passwordMatches = Password.Verify(cmd.Password ?? "", user?.PasswordHash ?? Password.Unmatched);
        if (user is null || !passwordMatches) return Results.Problem("Invalid email or password.", statusCode: 401);
        if (user.Blocked) return Results.Problem("Your account is blocked.", statusCode: 403);

        if (!policy.Required || user.TwoFactorOff) return SignIn(user, cmd.RememberMe);
        var device = DeviceProtector(protection);
        var known = user.TotpSecret is { } stored ? TotpSecrets.Reveal(protection, stored) : null;
        if (known is not null && IsTrustedDevice(context, device, user.Id, known))
        {
            if (TotpSecrets.Protected(user, known, protection)) session.Save(user);
            return SignIn(user, cmd.RememberMe);
        }
        if (known is null && !Totp.IsValidSecret(cmd.Secret))
        {
            var fresh = Totp.NewSecret();
            return Results.Ok(new Response("setup", fresh, Totp.Uri(fresh, user.Email)));
        }
        if (string.IsNullOrWhiteSpace(cmd.Code)) return Results.Ok(new Response("code"));

        var secret = known ?? cmd.Secret!;
        if (UseCode(user, secret, cmd.Code, failures, time) is { } problem) return problem;
        TotpSecrets.Protected(user, secret, protection);
        session.Save(user);
        context.Response.Cookies.Append(DeviceCookie, device.Protect(DeviceClaim(user.Id, secret), DeviceTrust), DeviceCookieOptions(time.GetUtcNow() + DeviceTrust));
        return SignIn(user, cmd.RememberMe);
    }

    public const string DeviceCookie = "seadog.device";
    static readonly TimeSpan DeviceTrust = TimeSpan.FromDays(365);

    // A device that passed the code once skips it until Logout clears this cookie. It names the user and their authenticator,
    // so resetting or turning off 2FA untrusts every device.
    // ponytail: one trusted account per device; a second account signing in with its code takes the trust over.
    public static CookieOptions DeviceCookieOptions(DateTimeOffset? expires = null) =>
        new() { HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict, Path = "/api/users", IsEssential = true, Expires = expires };

    static ITimeLimitedDataProtector DeviceProtector(IDataProtectionProvider protection) =>
        protection.CreateProtector("SeaDog.TrustedDevice").ToTimeLimitedDataProtector();

    static string DeviceClaim(Guid userId, string totpSecret) => $"{userId}:{Stamp(totpSecret)}";

    static bool IsTrustedDevice(HttpContext context, ITimeLimitedDataProtector device, Guid userId, string totpSecret)
    {
        if (context.Request.Cookies[DeviceCookie] is not { } cookie) return false;
        try { return device.Unprotect(cookie) == DeviceClaim(userId, totpSecret); }
        catch (CryptographicException) { return false; }
    }

    public const string CodeAlreadyUsed = "That code was already used. Wait for the next one.";

    /// <summary>Null when the code is right and unused, which records it on `user` (the caller saves); wrong or reused codes
    /// count towards a 15-minute lockout shared with recovery.</summary>
    public static IResult? UseCode(User user, string secret, string code, IMemoryCache failures, TimeProvider time)
    {
        var key = $"totp-failures:{user.Id}";
        StrongBox<int> attempts;
        lock (failures)
            attempts = failures.GetOrCreate(key, e => { e.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(15); return new StrongBox<int>(); })!;
        // Each check takes its slot before verifying, so parallel requests can't all slip in under the limit.
        if (Interlocked.Increment(ref attempts.Value) > MaxCodeFailures) return Results.Problem("Too many wrong codes. Try again in 15 minutes.", statusCode: 429);
        if (Totp.MatchingStep(secret, code, time.GetUtcNow()) is not { } step) return Results.Problem("Invalid code.", statusCode: 401);
        if (step <= user.TotpLastStep) return Results.Problem(CodeAlreadyUsed, statusCode: 401);
        failures.Remove(key);
        user.Apply(new TotpCodeUsed(step));
        return null;
    }

    public const string StampClaim = "seadog:stamp";

    // Cookies carry a stamp of the password hash, so every password change (a new salt each time) voids the cookies issued before it.
    public static string Stamp(string passwordHash) => Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(passwordHash)))[..16];

    /// <summary>Checked on every request: the user still exists, isn't blocked, and hasn't changed their password since this cookie.</summary>
    public static bool IsCurrent(ClaimsPrincipal principal, User? user) =>
        user is { Blocked: false } && principal.FindFirstValue(StampClaim) == Stamp(user.PasswordHash);

    /// <summary>Re-issues this device's cookie after its own password change, keeping its remember-me choice.</summary>
    public static IResult Renew(User user, string newPasswordHash, HttpContext context) =>
        SignIn(user, newPasswordHash, context.Features.Get<IAuthenticateResultFeature>()?.AuthenticateResult?.Properties?.IsPersistent == true);

    static IResult SignIn(User user, bool rememberMe) => SignIn(user, user.PasswordHash, rememberMe);

    static IResult SignIn(User user, string passwordHash, bool rememberMe)
    {
        var identity = new ClaimsIdentity([
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Role, user.Role),
            new Claim(StampClaim, Stamp(passwordHash)),
        ], CookieAuthenticationDefaults.AuthenticationScheme);
        return Results.SignIn(new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = rememberMe }, CookieAuthenticationDefaults.AuthenticationScheme);
    }
}
