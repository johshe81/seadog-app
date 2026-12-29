using Marten;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Caching.Memory;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class RecoveryTests
{
    static readonly DateTimeOffset Now = new(2026, 11, 20, 12, 0, 0, TimeSpan.Zero);

    readonly IDocumentSession session = Fakes.Session();
    readonly IMemoryCache failures = new MemoryCache(new MemoryCacheOptions());
    readonly User ann = User.Create(new UserRegistered(Guid.NewGuid(), "ann@sea.dog", Password.Hash("forgotten")));
    readonly string secret = Totp.NewSecret();
    TwoFactorPolicy policy = new(true);
    readonly IDataProtectionProvider protection = new EphemeralDataProtectionProvider();

    public RecoveryTests()
    {
        ann.Apply(new KeysSet("pk", "wrapped", "recovery-wrapped", Keys.HashRecovery("recovery-auth")));
        session.QueryAsync(Arg.Is<UserByEmail>(q => q.Email == "ann@sea.dog"), Arg.Any<CancellationToken>()).Returns(ann);
    }

    async Task<(IResult Result, List<object> Messages)> Recover(string? email = "ann@sea.dog", string? auth = "recovery-auth", string password = "new password",
        string wrapped = "new-wrapped", string newRecoveryWrapped = "new-recovery-wrapped", string? code = null)
    {
        var (result, messages) = await RecoverAccount.Handle(new(email!, auth!, password, wrapped, newRecoveryWrapped, "new-recovery-auth", code), session, failures, new FixedTime(Now), policy, protection);
        return (result, [.. messages]);
    }

    Task<IResult> GetKey(string? email = "ann@sea.dog", string? auth = "recovery-auth") => GetRecoveryKey.Handle(new(email!, auth!), session, policy);

    string RightCode => Totp.Code(secret, Now);

    // The check accepts the step before and after too, so a wrong code must miss all three.
    string WrongCode()
    {
        var accepted = new[] { -30, 0, 30 }.Select(s => Totp.Code(secret, Now.AddSeconds(s))).ToHashSet();
        return Enumerable.Range(0, 4).Select(i => i.ToString("D6")).First(c => !accepted.Contains(c));
    }

    [Fact]
    public void Recovery_hashes_are_plain_sha256_compared_in_constant_time()
    {
        var hash = Keys.HashRecovery("recovery-auth");

        Assert.True(Keys.RecoveryMatches("recovery-auth", hash));
        Assert.False(Keys.RecoveryMatches("recovery-auth!", hash));
        Assert.False(Keys.RecoveryMatches(null, hash));
        Assert.False(Keys.RecoveryMatches("recovery-auth", null));
    }

    [Fact]
    public async Task The_right_code_gets_the_recovery_wrapped_key() =>
        Assert.Equal(new GetRecoveryKey.Response("recovery-wrapped", false), (await GetKey(" Ann@Sea.Dog ")).Value<GetRecoveryKey.Response>());

    [Fact]
    public async Task Says_when_recovering_will_need_the_authenticator_code()
    {
        ann.Apply(new TotpEnabled(secret));
        Assert.True((await GetKey()).Value<GetRecoveryKey.Response>().NeedsCode);

        ann.Apply(new TwoFactorTurnedOff());
        Assert.False((await GetKey()).Value<GetRecoveryKey.Response>().NeedsCode);
    }

    [Theory]
    [InlineData("ann@sea.dog", "wrong")]
    [InlineData("ann@sea.dog", null)]
    [InlineData("bob@sea.dog", "recovery-auth")]
    [InlineData(null, "recovery-auth")]
    public async Task A_wrong_email_or_code_gets_nothing(string? email, string? auth)
    {
        Assert.Equal((403, GetRecoveryKey.Wrong), Problem(await GetKey(email, auth)));
        Assert.Equal((403, GetRecoveryKey.Wrong), Problem((await Recover(email, auth)).Result));
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Accounts_without_a_recovery_code_cannot_recover()
    {
        var old = Fakes.User("old@sea.dog");
        session.QueryAsync(Arg.Is<UserByEmail>(q => q.Email == "old@sea.dog"), Arg.Any<CancellationToken>()).Returns(old);

        Assert.Equal(403, (await GetKey("old@sea.dog", "")).Status());
    }

    [Fact]
    public async Task Blocked_users_cannot_recover()
    {
        ann.Apply(new UserBlocked(ann.Id));

        Assert.Equal((403, "Your account is blocked."), Problem((await Recover()).Result));
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Recovering_keeps_the_key_pair_with_a_new_password_and_a_new_code_and_alerts_the_owner()
    {
        var (result, messages) = await Recover();

        Assert.Equal(204, result.Status());
        Assert.Same(ann, Assert.Single(session.SavedUsers()));
        Assert.True(Password.Verify("new password", ann.PasswordHash));
        Assert.Equal(("pk", "new-wrapped", "new-recovery-wrapped"), (ann.PublicKey, ann.WrappedKey, ann.RecoveryWrappedKey));
        Assert.True(Keys.RecoveryMatches("new-recovery-auth", ann.RecoveryHash));
        Assert.False(Keys.RecoveryMatches("recovery-auth", ann.RecoveryHash));
        Assert.Equal(new SecurityAlert(ann.Id, "Your password was reset with your recovery code"), messages[0]);
        Assert.Equal(new SignedOutEverywhere(ann.Id), Assert.IsType<Wolverine.DeliveryMessage<SignedOutEverywhere>>(messages[1]).Message);
    }

    [Fact]
    public async Task Needs_the_authenticator_code_when_login_would()
    {
        ann.Apply(new TotpEnabled(secret));

        Assert.Equal((401, RecoverAccount.CodeNeeded), Problem((await Recover()).Result));
        Assert.Equal((401, "Invalid code."), Problem((await Recover(code: WrongCode())).Result));
        Assert.Empty(session.SavedUsers());

        Assert.Equal(204, (await Recover(code: RightCode)).Result.Status());
    }

    [Fact]
    public async Task The_authenticator_code_used_to_recover_cannot_be_used_again()
    {
        ann.Apply(new TotpEnabled(TotpSecrets.Protect(protection, secret)));
        Assert.Equal(204, (await Recover(code: RightCode)).Result.Status());

        Assert.Equal((401, Login.CodeAlreadyUsed), Problem((await Recover(auth: "new-recovery-auth", code: RightCode)).Result));
    }

    [Fact]
    public async Task Recovering_encrypts_a_secret_stored_before_encryption()
    {
        ann.Apply(new TotpEnabled(secret));

        Assert.Equal(204, (await Recover(code: RightCode)).Result.Status());

        Assert.True(TotpSecrets.IsProtected(ann.TotpSecret));
        Assert.Equal(secret, TotpSecrets.Reveal(protection, ann.TotpSecret!));
    }

    [Fact]
    public async Task Wrong_authenticator_codes_lock_recovery_like_login()
    {
        ann.Apply(new TotpEnabled(secret));
        for (var i = 0; i < Login.MaxCodeFailures; i++) Login.UseCode(ann, secret, WrongCode(), failures, new FixedTime(Now));

        Assert.Equal(429, (await Recover(code: RightCode)).Result.Status());
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task No_authenticator_code_where_2fa_is_off()
    {
        ann.Apply(new TotpEnabled(secret));
        ann.Apply(new TwoFactorTurnedOff());
        Assert.Equal(204, (await Recover()).Result.Status());

        policy = new(false);
        ann.Apply(new TwoFactorTurnedOn());
        ann.Apply(new TotpEnabled(secret));
        Assert.Equal(204, (await Recover(auth: "new-recovery-auth")).Result.Status());
    }

    [Fact]
    public async Task The_recovery_code_is_checked_before_the_authenticator_code()
    {
        ann.Apply(new TotpEnabled(secret));

        Assert.Equal(403, (await Recover(auth: "wrong", code: WrongCode())).Result.Status());
        Assert.Equal(0, failures.Get<int>($"totp-failures:{ann.Id}"));
    }

    [Theory]
    [InlineData("short", "new-wrapped", "new-recovery-wrapped", "Password must be at least 8 characters.")]
    [InlineData("new password", "", "new-recovery-wrapped", "Encryption keys are missing.")]
    [InlineData("new password", "new-wrapped", "", "Encryption keys are missing.")]
    public async Task Validates_input(string password, string wrapped, string newRecoveryWrapped, string detail)
    {
        Assert.Equal((400, detail), Problem((await Recover(password: password, wrapped: wrapped, newRecoveryWrapped: newRecoveryWrapped)).Result));
        Assert.Empty(session.SavedUsers());
    }

    static (int?, string?) Problem(IResult result) => (result.Status(), result.Detail());

    sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}

public class ChangeRecoveryCodeTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly User ann = User.Create(new UserRegistered(Guid.NewGuid(), "ann@sea.dog", Password.Hash("auth key")));

    public ChangeRecoveryCodeTests()
    {
        ann.Apply(new KeysSet("pk", "wrapped", "old-recovery-wrapped", Keys.HashRecovery("old-recovery-auth")));
        session.LoadAsync<User>(ann.Id, Arg.Any<CancellationToken>()).Returns(ann);
    }

    async Task<(IResult Result, List<object> Messages)> Change(string current = "auth key", string recoveryWrapped = "new-recovery-wrapped", Guid? userId = null)
    {
        var (result, messages) = await ChangeRecoveryCode.Handle(new(current, recoveryWrapped, "new-recovery-auth"), Fakes.Principal(userId ?? ann.Id), session);
        return (result, [.. messages]);
    }

    [Fact]
    public async Task Replaces_only_the_recovery_copy_and_alerts_the_owner()
    {
        var (result, messages) = await Change();

        Assert.Equal(204, result.Status());
        Assert.Same(ann, Assert.Single(session.SavedUsers()));
        Assert.Equal(("pk", "wrapped", "new-recovery-wrapped"), (ann.PublicKey, ann.WrappedKey, ann.RecoveryWrappedKey));
        Assert.True(Keys.RecoveryMatches("new-recovery-auth", ann.RecoveryHash));
        Assert.False(Keys.RecoveryMatches("old-recovery-auth", ann.RecoveryHash));
        Assert.Equal(new SecurityAlert(ann.Id, "Your recovery code was changed"), Assert.Single(messages));
    }

    [Theory]
    [InlineData("wrong", "new-recovery-wrapped", "Current password is wrong.")]
    [InlineData("auth key", "", "Encryption keys are missing.")]
    public async Task Validates_input(string current, string recoveryWrapped, string detail)
    {
        var (result, messages) = await Change(current, recoveryWrapped);

        Assert.Equal((400, detail), (result.Status(), result.Detail()));
        Assert.Empty(messages);
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Unknown_user_is_unauthorized() => Assert.Equal(401, (await Change(userId: Guid.NewGuid())).Result.Status());
}
