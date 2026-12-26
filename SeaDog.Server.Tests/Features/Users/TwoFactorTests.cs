using Marten;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Caching.Memory;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class LoginTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly IMemoryCache failures = new MemoryCache(new MemoryCacheOptions());
    readonly User user = User.Create(new UserRegistered(Guid.NewGuid(), "ann@sea.dog", Password.Hash("password1")));
    readonly string secret = Totp.NewSecret();
    TwoFactorPolicy policy = new(true);
    readonly IDataProtectionProvider protection = new EphemeralDataProtectionProvider();
    HttpContext context = new DefaultHttpContext();

    public LoginTests()
    {
        user.Apply(new KeysSet("pk", "wrapped", "rw", "rh"));
        session.QueryAsync(Arg.Any<UserByEmail>(), Arg.Any<CancellationToken>()).Returns(user);
    }

    Task<IResult> LogIn(string password = "password1", string? code = null, string? secret = null, string? device = null)
    {
        context = new DefaultHttpContext();
        if (device is not null) context.Request.Headers.Cookie = $"{Login.DeviceCookie}={device}";
        return Login.Handle(new("ann@sea.dog", password, Code: code, Secret: secret), session, failures, TimeProvider.System, policy, context, protection);
    }

    string? IssuedDevice() =>
        context.Response.Headers.SetCookie.ToString() is var c && c.StartsWith($"{Login.DeviceCookie}=") ? c[(Login.DeviceCookie.Length + 1)..c.IndexOf(';')] : null;

    async Task<string> TrustThisDevice()
    {
        await LogIn(code: CodeFor(secret));
        return IssuedDevice()!;
    }

    string CodeFor(string s) => Totp.Code(s, DateTimeOffset.UtcNow);
    string WrongCodeFor(string s) => ((int.Parse(CodeFor(s)) + 500_000) % 1_000_000).ToString("D6");

    User WithTotp() { user.Apply(new TotpEnabled(TotpSecrets.Protect(protection, secret))); return user; }

    sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    [Fact]
    public async Task Wrong_password_is_rejected_before_any_code_is_asked() =>
        Assert.Equal(401, (await LogIn("wrong-password")).Status());

    [Fact]
    public async Task Unknown_emails_get_the_same_answer_as_a_wrong_password()
    {
        session.QueryAsync(Arg.Any<UserByEmail>(), Arg.Any<CancellationToken>()).Returns((User?)null);
        var unknown = await LogIn();
        Assert.Equal((401, "Invalid email or password."), (unknown.Status(), unknown.Detail()));
    }

    [Fact]
    public async Task Blocked_users_cannot_log_in()
    {
        WithTotp().Apply(new UserBlocked(user.Id));
        Assert.Equal(403, (await LogIn(code: CodeFor(secret))).Status());
    }

    [Fact]
    public async Task Password_alone_signs_in_where_2fa_is_turned_off_for_everyone()
    {
        policy = new(false);
        WithTotp();
        Assert.IsType<SignInHttpResult>(await LogIn());
        Assert.Equal(401, (await LogIn("wrong-password")).Status());
    }

    [Fact]
    public async Task Password_alone_signs_in_a_user_with_2fa_turned_off()
    {
        user.Apply(new TwoFactorTurnedOff());
        Assert.IsType<SignInHttpResult>(await LogIn());
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Without_2fa_hands_out_a_new_secret_to_set_up()
    {
        var step = (await LogIn()).Value<Login.Response>();

        Assert.Equal("setup", step.Step);
        Assert.True(Totp.IsValidSecret(step.Secret));
        Assert.Equal($"otpauth://totp/SeaDog:ann%40sea.dog?secret={step.Secret}&issuer=SeaDog", step.Uri);
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Setup_with_a_malformed_secret_starts_over() =>
        Assert.Equal("setup", (await LogIn(code: "123456", secret: "not base32!")).Value<Login.Response>().Step);

    [Fact]
    public async Task Setup_confirmed_with_a_code_enables_2fa_and_signs_in()
    {
        Assert.IsType<SignInHttpResult>(await LogIn(code: CodeFor(secret), secret: secret));

        Assert.True(TotpSecrets.IsProtected(user.TotpSecret));
        Assert.Equal(secret, TotpSecrets.Reveal(protection, user.TotpSecret!));
        Assert.NotNull(user.TotpLastStep);
        Assert.Same(user, Assert.Single(session.SavedUsers()));
    }

    [Fact]
    public async Task Setup_with_a_wrong_code_enables_nothing()
    {
        Assert.Equal(401, (await LogIn(code: WrongCodeFor(secret), secret: secret)).Status());
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task With_2fa_asks_for_the_code()
    {
        WithTotp();
        Assert.Equal(new Login.Response("code"), (await LogIn()).Value<Login.Response>());
    }

    [Fact]
    public async Task Correct_code_signs_in_with_the_role()
    {
        WithTotp().Apply(new AdminGranted());

        var result = Assert.IsType<SignInHttpResult>(await LogIn(code: CodeFor(secret)));

        Assert.True(result.Principal.IsInRole(Roles.Admin));
        Assert.True(Login.IsCurrent(result.Principal, user));
        Assert.Same(user, Assert.Single(session.SavedUsers()));
    }

    [Fact]
    public async Task A_code_cannot_be_used_twice()
    {
        WithTotp();
        var code = CodeFor(secret);
        await LogIn(code: code);

        var replay = await LogIn(code: code);

        Assert.Equal((401, Login.CodeAlreadyUsed), (replay.Status(), replay.Detail()));
        Assert.Null(IssuedDevice());
    }

    [Fact]
    public void Once_a_code_is_used_older_ones_are_refused_and_newer_ones_accepted()
    {
        var now = DateTimeOffset.FromUnixTimeSeconds(1_800_000_000);
        var at = (int seconds) => new FixedTime(now.AddSeconds(seconds));

        Assert.Null(Login.UseCode(user, secret, Totp.Code(secret, now.AddSeconds(30)), failures, at(0)));
        Assert.Equal(Login.CodeAlreadyUsed, Login.UseCode(user, secret, Totp.Code(secret, now), failures, at(0))?.Detail());
        Assert.Null(Login.UseCode(user, secret, Totp.Code(secret, now.AddSeconds(60)), failures, at(60)));
        Assert.Equal(now.AddSeconds(60).ToUnixTimeSeconds() / 30, user.TotpLastStep);
    }

    [Fact]
    public void Stored_secrets_are_encrypted()
    {
        var stored = TotpSecrets.Protect(protection, secret);

        Assert.DoesNotContain(secret, stored);
        Assert.Equal(secret, TotpSecrets.Reveal(protection, stored));
        Assert.Throws<System.Security.Cryptography.CryptographicException>(() => TotpSecrets.Reveal(new EphemeralDataProtectionProvider(), stored));
    }

    [Fact]
    public async Task A_secret_stored_before_encryption_still_works_and_is_encrypted_once_used()
    {
        user.Apply(new TotpEnabled(secret));

        Assert.IsType<SignInHttpResult>(await LogIn(code: CodeFor(secret)));

        Assert.True(TotpSecrets.IsProtected(user.TotpSecret));
        Assert.Equal(secret, TotpSecrets.Reveal(protection, user.TotpSecret!));
        Assert.Same(user, Assert.Single(session.SavedUsers()));
    }

    [Fact]
    public async Task A_trusted_device_encrypts_a_secret_stored_before_encryption()
    {
        WithTotp();
        var device = await TrustThisDevice();
        session.ClearReceivedCalls();
        user.Apply(new TotpEnabled(secret));

        Assert.IsType<SignInHttpResult>(await LogIn(device: device));

        Assert.True(TotpSecrets.IsProtected(user.TotpSecret));
        Assert.Same(user, Assert.Single(session.SavedUsers()));
    }

    [Fact]
    public async Task A_trusted_device_with_an_encrypted_secret_saves_nothing()
    {
        WithTotp();
        var device = await TrustThisDevice();
        session.ClearReceivedCalls();

        Assert.IsType<SignInHttpResult>(await LogIn(device: device));
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task A_sent_secret_cannot_replace_an_enabled_one()
    {
        WithTotp();
        var other = Totp.NewSecret();
        Assert.Equal(401, (await LogIn(code: CodeFor(other), secret: other)).Status());
        Assert.IsType<SignInHttpResult>(await LogIn(code: CodeFor(secret), secret: other));
    }

    [Fact]
    public async Task Locks_out_codes_after_repeated_failures()
    {
        WithTotp();
        for (var i = 0; i < Login.MaxCodeFailures; i++)
            Assert.Equal(401, (await LogIn(code: WrongCodeFor(secret))).Status());

        Assert.Equal(429, (await LogIn(code: CodeFor(secret))).Status());
    }

    [Fact]
    public void Parallel_wrong_codes_get_no_more_tries_than_the_limit()
    {
        var statuses = new System.Collections.Concurrent.ConcurrentBag<int?>();

        Parallel.For(0, 50, _ => statuses.Add(Login.UseCode(user, secret, WrongCodeFor(secret), failures, TimeProvider.System)?.Status()));

        Assert.Equal(Login.MaxCodeFailures, statuses.Count(s => s == 401));
        Assert.Equal(50 - Login.MaxCodeFailures, statuses.Count(s => s == 429));
    }

    [Fact]
    public async Task A_correct_code_trusts_the_device_so_the_next_login_needs_only_the_password()
    {
        WithTotp();
        var device = await TrustThisDevice();

        Assert.Contains("path=/api/users", context.Response.Headers.SetCookie.ToString());
        Assert.IsType<SignInHttpResult>(await LogIn(device: device));
        Assert.Equal(401, (await LogIn("wrong-password", device: device)).Status());
    }

    [Fact]
    public async Task Confirming_setup_trusts_the_device()
    {
        await LogIn(code: CodeFor(secret), secret: secret);
        var device = IssuedDevice();
        user.Apply(new TotpEnabled(secret));

        Assert.IsType<SignInHttpResult>(await LogIn(device: device));
    }

    [Fact]
    public async Task Wrong_codes_and_password_only_logins_trust_nothing()
    {
        WithTotp();
        await LogIn(code: WrongCodeFor(secret));
        Assert.Null(IssuedDevice());
        await LogIn();
        Assert.Null(IssuedDevice());
    }

    [Fact]
    public async Task A_forged_cookie_still_asks_for_the_code()
    {
        WithTotp();
        Assert.Equal(new Login.Response("code"), (await LogIn(device: "forged")).Value<Login.Response>());
    }

    [Fact]
    public async Task Another_users_trusted_device_still_asks_for_the_code()
    {
        WithTotp();
        var device = await TrustThisDevice();
        var bob = User.Create(new UserRegistered(Guid.NewGuid(), "bob@sea.dog", Password.Hash("password1")));
        bob.Apply(new KeysSet("pk", "wrapped", "rw", "rh"));
        bob.Apply(new TotpEnabled(secret));
        session.QueryAsync(Arg.Any<UserByEmail>(), Arg.Any<CancellationToken>()).Returns(bob);

        Assert.Equal(new Login.Response("code"), (await LogIn(device: device)).Value<Login.Response>());
    }

    [Fact]
    public async Task Resetting_2fa_untrusts_the_device()
    {
        WithTotp();
        var device = await TrustThisDevice();
        user.Apply(new TotpReset());
        user.Apply(new TotpEnabled(Totp.NewSecret()));

        Assert.Equal(new Login.Response("code"), (await LogIn(device: device)).Value<Login.Response>());
    }

    [Fact]
    public async Task Without_an_authenticator_a_trusted_device_still_sets_one_up()
    {
        WithTotp();
        var device = await TrustThisDevice();
        user.Apply(new TotpReset());

        Assert.Equal("setup", (await LogIn(device: device)).Value<Login.Response>().Step);
    }

    [Fact]
    public async Task Success_clears_earlier_failures()
    {
        WithTotp();
        for (var i = 0; i < Login.MaxCodeFailures - 1; i++) await LogIn(code: WrongCodeFor(secret));
        await LogIn(code: CodeFor(secret));

        Assert.Equal(401, (await LogIn(code: WrongCodeFor(secret))).Status());
    }
}

public class ResetTwoFactorTests
{
    readonly User ann = Fakes.User("ann@sea.dog");
    readonly IDocumentSession session = Fakes.Session();

    [Fact]
    public void Clears_the_secret_so_the_next_login_sets_up_again()
    {
        ann.Apply(new TotpEnabled(Totp.NewSecret()));
        Assert.Equal(204, ResetTwoFactor.Handle(ann, session).Status());
        Assert.Null(ann.TotpSecret);
        Assert.Same(ann, Assert.Single(session.SavedUsers()));
    }

    [Fact]
    public void Does_nothing_without_2fa()
    {
        Assert.Equal(204, ResetTwoFactor.Handle(ann, session).Status());
        Assert.Empty(session.SavedUsers());
    }
}

public class SetTwoFactorTests
{
    readonly User ann = Fakes.User("ann@sea.dog");
    readonly IDocumentSession session = Fakes.Session();

    [Fact]
    public void Turning_off_drops_the_authenticator_and_turning_on_again_needs_a_new_one()
    {
        ann.Apply(new TotpEnabled(Totp.NewSecret()));
        Assert.Equal(204, SetTwoFactor.Handle(new(false), ann, session).Status());
        Assert.Equal((true, null), (ann.TwoFactorOff, ann.TotpSecret));

        SetTwoFactor.Handle(new(true), ann, session);
        Assert.Equal((false, null), (ann.TwoFactorOff, ann.TotpSecret));
        Assert.Equal([ann, ann], session.SavedUsers());
    }

    [Fact]
    public void Setting_the_current_state_does_nothing()
    {
        SetTwoFactor.Handle(new(true), ann, session);
        ann.Apply(new TwoFactorTurnedOff());
        SetTwoFactor.Handle(new(false), ann, session);
        Assert.Empty(session.SavedUsers());
    }
}

public class SessionTests
{
    readonly User ann = User.Create(new UserRegistered(Guid.NewGuid(), "ann@sea.dog", Password.Hash("password1")));

    [Fact]
    public void A_cookie_from_the_current_password_is_valid() => Assert.True(Login.IsCurrent(Fakes.SignedIn(ann), ann));

    [Fact]
    public void A_password_change_ends_earlier_sessions()
    {
        var before = Fakes.SignedIn(ann);
        ann.Apply(new PasswordChanged(Password.Hash("password2"), "wrapped"));

        Assert.False(Login.IsCurrent(before, ann));
    }

    [Fact]
    public void Cookies_without_a_stamp_are_rejected() => Assert.False(Login.IsCurrent(Fakes.Principal(ann.Id), ann));

    [Fact]
    public void Blocked_or_deleted_users_are_rejected()
    {
        var session = Fakes.SignedIn(ann);
        Assert.False(Login.IsCurrent(session, null));
        ann.Apply(new UserBlocked(ann.Id));
        Assert.False(Login.IsCurrent(session, ann));
    }
}
